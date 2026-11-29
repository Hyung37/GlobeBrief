-- 아이디·비밀번호 찾기 요청 (2026-11-29). 로그인하지 않은 사용자가 이름·학번·학교 이메일을 보내면 여기에 쌓이고,
-- 관리자가 /admin에서 가입 정보와 대조해 처리한다(lib/auth/account-request.ts). 사용자 화면에는 일치 여부를 보여 주지 않는다.
-- 서버(service_role)만 읽고 쓴다 — 공개 키(anon)·로그인 회원(authenticated)에게는 표 권한도 정책도 주지 않는다.
-- 접수 30일 뒤 서버가 지운다(ACCOUNT_REQUEST_KEEP_DAYS, 개인정보 처리방침 2번). 일치한 계정이 탈퇴하면 그 요청도 함께 지운다.
-- Checked by tests/unit/grants.test.ts, tests/unit/account-request-routes.test.ts.

create table public.account_requests (
  id uuid primary key default gen_random_uuid(),
  kinds text[] not null check (cardinality(kinds) between 1 and 2 and kinds <@ array['username', 'password']::text[]),
  full_name text not null check (char_length(full_name) between 2 and 30),
  student_id text not null check (student_id ~ '^[0-9]{5,12}$'),
  school_email text not null check (char_length(school_email) between 3 and 254),
  -- 접수할 때 이름·학번·학교 이메일이 모두 일치한 계정 (없으면 null). 화면 표시는 관리자가 볼 때 다시 대조한다
  user_id uuid references auth.users (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'done', 'rejected')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references auth.users (id) on delete set null
);

-- 같은 학교 이메일로는 처리 중인 요청을 하나만 (다시 보내면 찾는 것만 합친다)
create unique index account_requests_one_open on public.account_requests (school_email) where status = 'open';
create index account_requests_created on public.account_requests (created_at desc);

alter table public.account_requests enable row level security;
revoke all on public.account_requests from anon, authenticated;
grant select, insert, update, delete on public.account_requests to service_role;
