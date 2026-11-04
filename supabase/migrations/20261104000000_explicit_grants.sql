-- Explicit Data API privileges. Supabase no longer grants anon/authenticated/service_role
-- access to new public tables by default (changelog 45329: new projects from 2026-05-30,
-- existing projects from 2026-10-30), while older projects still auto-grant every privilege.
-- Either way, start from nothing and grant only what the RLS policies in
-- 20261014000000_init.sql and the app need. RLS still decides which rows.
-- Checked by tests/unit/grants.test.ts.

-- Start clean (also removes init's column-level grants; they are re-granted below).
revoke all on all tables in schema public from anon, authenticated;

-- Future tables and functions are not exposed until a migration grants them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- Worker (scripts, GitHub Actions). service_role bypasses RLS but still needs privileges.
grant select, insert, update, delete on all tables in schema public to service_role;

-- Public reads (policies without auth.uid()).
grant select on
  public.countries, public.entities, public.entity_aliases, public.entity_relations,
  public.articles, public.article_countries, public.analysis_runs, public.article_localizations,
  public.article_entities, public.article_matches, public.instruments, public.market_bars
  to anon, authenticated;

-- Owner-only personal data (signed-in users; RLS limits rows to auth.uid()).
grant select on public.profiles, public.feed_items, public.notifications to authenticated;
grant select, insert, delete on public.interests to authenticated;
-- Users may only flip read_at on notifications and edit settings on interests/profiles.
grant update (read_at) on public.notifications to authenticated;
grant update (include_indirect, high_importance_only, notifications_enabled) on public.interests to authenticated;
grant update (display_language, timezone) on public.profiles to authenticated;

-- Functions: trigger functions are never called directly; my_feed is for signed-in users.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.enforce_interest_limit() from public, anon, authenticated;
revoke all on function public.my_feed(text, timestamptz, uuid, int) from public, anon;
grant execute on function public.my_feed(text, timestamptz, uuid, int) to authenticated;
