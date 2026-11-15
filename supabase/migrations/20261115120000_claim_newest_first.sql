-- Analyze the newest articles first. RSS adds ~250 articles a day and AI analysis is capped at
-- 100 a day, so oldest-first left today's news unanalyzed (11/15: 339 pending). Everything else is
-- unchanged: due jobs only, at most 3 attempts, expired leases are reclaimed, skip locked.
-- CREATE OR REPLACE keeps the existing grants (execute for service_role only).
-- Checked by tests/unit/jobs.test.ts.
create or replace function public.claim_jobs(p_owner text, p_type text, p_limit int, p_lease_seconds int)
returns setof public.processing_jobs
language sql security definer set search_path = public as $$
  update processing_jobs j
     set status = 'processing', lease_owner = p_owner,
         lease_until = now() + make_interval(secs => p_lease_seconds),
         attempts = j.attempts + 1, updated_at = now()
   where j.id in (
     select id from processing_jobs
      where type = p_type
        and attempts < 3
        and ((status in ('pending','retry_wait') and next_retry_at <= now())
             or (status = 'processing' and lease_until < now()))
      order by created_at desc
      limit p_limit
      for update skip locked)
  returning j.*;
$$;
