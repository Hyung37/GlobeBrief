-- 마이그레이션 적용 여부 확인 (읽기 전용 — 아무것도 바꾸지 않는다). Supabase SQL Editor에 붙여 넣고 Run.
-- 각 줄은 그 마이그레이션이 만드는 표·칸·함수·정책·권한이 실제 DB에 있는지 본다.
-- "안 됨"인 파일만 supabase/migrations/에서 열어 **파일 이름 순서대로** 실행한다.
with checks(file, applied) as (
  values
  ('20261014000000_init.sql', to_regclass('public.articles') is not null),
  ('20261015000000_article_image.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'articles' and column_name = 'image_url')),
  ('20261104000000_explicit_grants.sql', to_regclass('public.profiles') is not null and not has_table_privilege('anon', 'public.profiles', 'SELECT')),
  ('20261111000000_predictions.sql', to_regclass('public.predictions') is not null),
  ('20261111120000_watchlist.sql', to_regclass('public.watchlist_items') is not null),
  ('20261111130000_profile_signup.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'username')),
  ('20261114000000_scheduler.sql', to_regprocedure('private.dispatch_workflow(text,jsonb)') is not null),
  ('20261114120000_article_source_seen.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'articles' and column_name = 'source_seen_at')),
  ('20261115000000_fix_analysis_read_policy.sql', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'analysis_runs' and policyname = 'analysis_read' and qual not like '%latest_analysis_id = a.id%')),
  ('20261115120000_claim_newest_first.sql', coalesce((select prosrc ilike '%created_at desc%' from pg_proc where oid = to_regprocedure('public.claim_jobs(text,text,integer,integer)')), false)),
  ('20261118000000_profile_plan.sql', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'plan')),
  ('20261118120000_hide_article_text.sql', to_regclass('public.articles') is not null and not has_column_privilege('anon', 'public.articles', 'text', 'SELECT')),
  ('20261118130000_drop_translated_text.sql', exists (select 1 from pg_constraint where conname = 'article_localizations_no_translated_excerpt')),
  ('20261118140000_member_approval.sql', to_regprocedure('public.is_member()') is not null and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'articles' and policyname = 'articles_read' and qual like '%is_member%')),
  ('20261129000000_login_attempts.sql', to_regprocedure('public.reserve_login_attempt(uuid,integer)') is not null),
  ('20261129010000_personal_member_only.sql', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'interests' and policyname = 'interests_ins' and with_check like '%is_member%')),
  ('20261129020000_account_requests.sql', to_regclass('public.account_requests') is not null)
)
select file as "마이그레이션", case when applied then '적용됨' else '안 됨 ← 실행 필요' end as "상태"
from checks
order by file;
