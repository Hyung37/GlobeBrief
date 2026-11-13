-- On-time trigger for the Predictions workflow (docs/adr/0004-next-day-prediction.md).
-- GitHub delayed this repository's scheduled runs by 4–8 hours (11/12–11/13), so forecasts were
-- stored after the open. pg_cron fires on time and starts the workflow through the GitHub API
-- (workflow_dispatch starts within about a minute). The workflow keeps its own schedule as a
-- late fallback; a second run for the same session never replaces the first forecast.
--
-- Token: a fine-grained GitHub token for Hyung37/GlobeBrief with "Actions: Read and write" only,
-- stored in Vault under the name below. Until it exists, dispatch_workflow sends nothing.
--   select vault.create_secret('<token>', 'github_dispatch_token', 'GlobeBrief Actions dispatch');
-- (or Dashboard → Integrations → Vault → Add new secret). Never put the token in this file.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.dispatch_workflow(workflow text, inputs jsonb default '{}')
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  token text;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if token is null or token = '' then
    raise warning 'github_dispatch_token is not in Vault; % not dispatched', workflow;
    return null;
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/Hyung37/GlobeBrief/actions/workflows/' || workflow || '/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', inputs),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'globebrief-scheduler',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );
end $$;
revoke all on function private.dispatch_workflow(text, jsonb) from public, anon, authenticated;

-- pg_cron runs in UTC. Same times as .github/workflows/predictions.yml (checked by tests/unit/scheduler.test.ts).
-- cron.schedule with a name replaces an existing job of that name, so re-running this file does not duplicate.
select cron.schedule('globebrief-predict-kr', '20 22 * * 0-4', $$select private.dispatch_workflow('predictions.yml', '{"market":"KR"}')$$);
select cron.schedule('globebrief-predict-us', '30 12 * * 1-5', $$select private.dispatch_workflow('predictions.yml', '{"market":"US"}')$$);
