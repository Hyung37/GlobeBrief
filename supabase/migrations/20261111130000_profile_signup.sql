-- 회원가입 항목: 아이디 · 생년월일 · 성별(남성/여성/알 수 없음). 비밀번호는 Supabase Auth가 보관한다.
-- 계정은 서버(/api/auth/signup)가 service role로 만들고, 값은 user_metadata로 넘겨 아래 트리거가 profiles에 옮긴다.
-- 사용자는 이 칸들을 고칠 수 없다(update 권한은 display_language·timezone만 — 20261104000000_explicit_grants.sql).
alter table public.profiles add column username text unique check (username ~ '^[a-z][a-z0-9_]{3,19}$');
alter table public.profiles add column birth_date date check (birth_date >= date '1900-01-01');
alter table public.profiles add column gender text check (gender in ('male', 'female', 'unknown'));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, username, birth_date, gender)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(new.raw_user_meta_data ->> 'birth_date', '')::date,
    nullif(new.raw_user_meta_data ->> 'gender', '')
  )
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
