-- Fix: analysis_read compared `a.latest_analysis_id = id`, and inside the EXISTS subquery Postgres
-- bound `id` to articles.id, so the condition was never true and no signed-in user or visitor could
-- read any analysis (article pages showed no AI summary, evidence or translation in live mode).
-- Qualify the outer row. Checked by tests/unit/rls-policies.test.ts.
drop policy if exists analysis_read on public.analysis_runs;
create policy analysis_read on public.analysis_runs for select
  using (status = 'succeeded' and exists (select 1 from public.articles a where a.latest_analysis_id = analysis_runs.id and a.status = 'visible'));
