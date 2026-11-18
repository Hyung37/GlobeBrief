-- 요금제(구독): 비행기 실시간 위치 같은 구독자 전용 기능에 쓴다. 결제는 이번 범위 밖이다.
-- 기본은 free. 사용자는 이 칸을 고칠 수 없다(update 권한은 display_language·timezone만 — 20261104000000_explicit_grants.sql).
-- 관리자가 SQL Editor에서 지정한다:
--   update public.profiles set plan = 'subscriber' where username = '<아이디>';
alter table public.profiles add column plan text not null default 'free' check (plan in ('free', 'subscriber'));
