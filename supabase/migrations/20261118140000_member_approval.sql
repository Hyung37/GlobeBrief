-- 회원제 DB 잠금 (2026-11-18): 뉴스·기사·분석·시세·예측은 승인된 회원만 읽는다.
-- 승인 상태는 표가 아니라 Supabase Auth의 app_metadata.member_status에 있다(서버가 관리자 키로만 바꿈, 사용자는 못 고침 —
-- lib/auth/member.ts memberStatusOf와 같은 규칙). 웹은 이 SQL 없이도 회원제로 동작한다(서버 API가 막음).
-- 이 SQL은 화면을 거치지 않는 Data API 직접 요청(공개 키)까지 막는 추가 잠금이다 — 언제 실행해도 된다.
-- 카탈로그(나라·대상·별칭·관계·종목 목록)는 기사 내용이 아니라 그대로 공개.
-- Checked by tests/unit/grants.test.ts, tests/unit/rls-policies.test.ts.

-- 1) 호출한 사람이 승인된 회원인지 (자기 계정만 본다, 인자 없음).
--    표시가 없는 계정은 회원제 전(2026-11-19 00:00 KST 이전)에 만든 기존 계정만 승인으로 본다.
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users u where u.id = auth.uid()
      and coalesce(u.raw_app_meta_data ->> 'member_status',
                   case when u.created_at < timestamptz '2026-11-19 00:00:00+09:00' then 'approved' else 'pending' end) = 'approved'
  );
$$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

-- 2) 회원 전용 표: 공개 읽기 정책을 회원 조건으로 바꾼다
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

-- 3) 표 권한: 비회원(anon)은 아무것도 못 읽고, 로그인 사용자는 정책(승인 여부)에 따른다.
--    기사 본문(text)도 회원에게는 연다 (20261118120000_hide_article_text.sql의 칸 제한을 대신함 — 비회원은 표 전체가 막힘)
revoke select on public.articles, public.article_countries, public.analysis_runs, public.article_localizations,
  public.article_entities, public.article_matches, public.market_bars, public.predictions from anon, authenticated;
grant select on public.articles, public.article_countries, public.analysis_runs, public.article_localizations,
  public.article_entities, public.article_matches, public.market_bars, public.predictions to authenticated;
