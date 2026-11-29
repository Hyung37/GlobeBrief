-- 로그인 시도 횟수를 한 번에(원자적으로) 센다 (2026-11-29 코드 검토).
-- 예전: 잠금 확인 → 비밀번호 확인 → 틀린 횟수 +1(읽고 나서 쓰기)이 따로따로라, 50번을 동시에 보내면 모두 잠금 확인을 통과해
-- 50번 비밀번호를 시험할 수 있었고 틀린 횟수도 1~2만 늘었다.
-- 이제 /api/auth/login이 비밀번호를 확인하기 **전에** reserve_login_attempt로 시도 1번을 쓴다. 갱신할 행 자신(u)의 값으로만
-- 계산하는 한 행 UPDATE라, 동시에 와도 하나씩 처리되고 나중 요청은 바뀐 값으로 조건을 다시 확인한다(따로 읽는 하위 질의를 쓰면
-- 나중 요청이 옛 값을 쓸 수 있어 쓰지 않는다). 이미 p_max번이면 -1을 돌려줘 비밀번호를 시험하지 않는다.
-- 맞으면 서버가 기록을 지우고(lib/auth/member.ts withLoginReset), 인증 서비스 장애처럼 비밀번호와 무관한 실패는
-- refund_login_attempt로 되돌린다. 저장 위치는 그대로 Auth app_metadata(login_failures, locked_at — 사용자는 못 고침).
-- 서버(service_role)만 부른다. Checked by tests/unit/grants.test.ts, tests/unit/login-attempts.test.ts.

-- app_metadata의 틀린 횟수 (숫자가 아니면 0 — lib/auth/member.ts loginLockOf와 같은 규칙)
create or replace function public.login_failures_of(meta jsonb) returns int
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(meta -> 'login_failures') = 'number'
              then greatest(floor((meta ->> 'login_failures')::numeric)::int, 0) else 0 end;
$$;

create or replace function public.reserve_login_attempt(p_user uuid, p_max int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  update auth.users u
     set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
           || jsonb_build_object('login_failures', public.login_failures_of(u.raw_app_meta_data) + 1)
           || case when public.login_failures_of(u.raw_app_meta_data) + 1 >= p_max
                   then jsonb_build_object('locked_at', to_jsonb(now())) else '{}'::jsonb end
   where u.id = p_user
     and public.login_failures_of(u.raw_app_meta_data) < p_max
  returning public.login_failures_of(u.raw_app_meta_data) into n;
  return coalesce(n, -1);
end $$;

create or replace function public.refund_login_attempt(p_user uuid, p_max int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  update auth.users u
     set raw_app_meta_data = case
           when public.login_failures_of(u.raw_app_meta_data) - 1 <= 0
             then coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'login_failures' - 'locked_at'
           when public.login_failures_of(u.raw_app_meta_data) - 1 < p_max
             then (coalesce(u.raw_app_meta_data, '{}'::jsonb) - 'locked_at')
                  || jsonb_build_object('login_failures', public.login_failures_of(u.raw_app_meta_data) - 1)
           else coalesce(u.raw_app_meta_data, '{}'::jsonb)
                || jsonb_build_object('login_failures', public.login_failures_of(u.raw_app_meta_data) - 1)
         end
   where u.id = p_user
     and public.login_failures_of(u.raw_app_meta_data) > 0
  returning public.login_failures_of(u.raw_app_meta_data) into n;
  return coalesce(n, 0);
end $$;

revoke all on function public.reserve_login_attempt(uuid, int) from public, anon, authenticated;
revoke all on function public.refund_login_attempt(uuid, int) from public, anon, authenticated;
grant execute on function public.reserve_login_attempt(uuid, int) to service_role;
grant execute on function public.refund_login_attempt(uuid, int) to service_role;
