-- 회원제 (2026-11-18): 가입 → 관리자 승인 → 로그인. 뉴스·기사·분석·시세·예측은 승인된 회원만 읽는다.
-- 비회원(anon)과 승인 대기 계정은 이 표들을 읽지 못한다 — 화면을 거치지 않는 Data API 직접 요청도 같다.
-- 카탈로그(나라·대상·별칭·관계·종목 목록)는 기사 내용이 아니라 그대로 공개.
-- 기존 계정(테스터)은 승인 상태로 유지한다. 관리자 지정은 SQL로만 (docs/RUNBOOK.md 회원 승인 절).
-- 적용 순서: 이 SQL을 먼저 실행하고 웹을 배포한다(새 웹은 상태 칸을 못 읽으면 모두 승인 대기로 본다).
-- Checked by tests/unit/grants.test.ts, tests/unit/rls-policies.test.ts.

-- 1) 가입 정보·상태·역할
alter table public.profiles add column status text not null default 'pending' check (status in ('pending', 'approved'));
alter table public.profiles add column role text not null default 'member' check (role in ('member', 'admin'));
alter table public.profiles add column school_email text unique check (school_email = lower(school_email));
alter table public.profiles add column full_name text check (char_length(full_name) between 2 and 30);
alter table public.profiles add column student_id text unique check (student_id ~ '^[0-9]{5,12}$');
alter table public.profiles add column created_at timestamptz not null default now();
-- 기존 계정(테스터)은 승인된 회원으로 유지
update public.profiles set status = 'approved';

-- 가입 트리거: 학교 이메일·이름·학번만 더 옮긴다. 상태·역할은 기본값(대기·일반)에 맡긴다 — 요청 값으로 정하지 않는다
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, username, birth_date, gender, school_email, full_name, student_id)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(new.raw_user_meta_data ->> 'birth_date', '')::date,
    nullif(new.raw_user_meta_data ->> 'gender', ''),
    nullif(new.raw_user_meta_data ->> 'school_email', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'student_id', '')
  )
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 2) 호출한 사람이 승인된 회원인지 (자기 행만 본다, 인자 없음)
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and status = 'approved');
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- 3) 회원 전용 표: 공개 읽기 정책을 회원 조건으로 바꾼다
drop policy if exists articles_read on public.articles;
create policy articles_read on public.articles for select using (status = 'visible' and public.is_member());
drop policy if exists article_countries_read on public.article_countries;
create policy article_countries_read on public.article_countries for select
  using (public.is_member() and exists (select 1 from public.articles a where a.id = article_countries.article_id and a.status = 'visible'));
drop policy if exists analysis_read on public.analysis_runs;
create policy analysis_read on public.analysis_runs for select
  using (status = 'succeeded' and public.is_member() and exists (select 1 from public.articles a where a.latest_analysis_id = analysis_runs.id and a.status = 'visible'));
drop policy if exists localizations_read on public.article_localizations;
create policy localizations_read on public.article_localizations for select using (public.is_member());
drop policy if exists article_entities_read on public.article_entities;
create policy article_entities_read on public.article_entities for select using (public.is_member());
drop policy if exists matches_read on public.article_matches;
create policy matches_read on public.article_matches for select using (validation_status = 'passed' and public.is_member());
drop policy if exists bars_read on public.market_bars;
create policy bars_read on public.market_bars for select using (public.is_member());
drop policy if exists predictions_read on public.predictions;
create policy predictions_read on public.predictions for select using (public.is_member());

-- 4) 표 권한: 비회원(anon)은 아무것도 못 읽고, 로그인 사용자는 정책(승인 여부)에 따른다.
--    기사 본문(text)도 회원에게는 다시 연다 (20261118120000_hide_article_text.sql의 칸 제한을 대신함 — 비회원은 표 전체가 막힘)
revoke select on public.articles, public.article_countries, public.analysis_runs, public.article_localizations,
  public.article_entities, public.article_matches, public.market_bars, public.predictions from anon, authenticated;
grant select on public.articles, public.article_countries, public.analysis_runs, public.article_localizations,
  public.article_entities, public.article_matches, public.market_bars, public.predictions to authenticated;
