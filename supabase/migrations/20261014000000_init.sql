-- GlobeBrief initial schema (TRD §6). Times are timestamptz (UTC), countries ISO alpha-2.
-- Write access to pipeline tables is service_role only (RLS on, no policies for anon/authenticated).

create extension if not exists pgcrypto;

-- ───────────────────────── Reference data ─────────────────────────
create table public.countries (
  code char(2) primary key check (code ~ '^[A-Z]{2}$'),
  name_ko text not null,
  name_en text not null,
  centroid_lat double precision,
  centroid_lng double precision,
  news_supported boolean not null default false
);

create table public.entities (
  id text primary key,                       -- stable catalog id, e.g. co-samsung-elec
  type text not null check (type in ('country','company','industry','event','instrument')),
  canonical_name text not null,
  name_ko text not null,
  name_en text not null,
  country_code char(2) references public.countries(code),
  followable boolean not null default true,
  active boolean not null default true
);

create table public.entity_aliases (
  entity_id text not null references public.entities(id) on delete cascade,
  language text not null,
  alias text not null,
  normalized_alias text not null,
  primary key (entity_id, language, normalized_alias)   -- no global uniqueness: aliases may be shared
);
create index entity_aliases_norm_idx on public.entity_aliases (normalized_alias);

create table public.entity_relations (
  id text primary key,
  from_entity_id text not null references public.entities(id),
  to_entity_id text not null references public.entities(id),
  relation_type text not null,
  scope_json jsonb not null default '{}',
  evidence_url text,
  evidence_text text not null,
  verified_at date,
  valid_from date,
  valid_to date,
  approved boolean not null default false,
  synthetic boolean not null default false,
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);

-- ───────────────────────── Articles & analysis ─────────────────────────
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  canonical_url text not null,
  url_hash text not null unique,
  source text not null,
  source_country char(2),                    -- publisher country (NOT the event country)
  original_language text not null,
  category text check (category in ('economy','politics','technology','society')),
  title text not null,
  published_at timestamptz,                  -- null when the publisher gave none; never back-filled
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  content_hash text not null,
  analysis_basis text not null check (analysis_basis in ('full_text','excerpt','title_only')),
  text text,                                 -- only what the provider allows us to keep
  latest_analysis_id uuid,
  analysis_status text not null default 'pending' check (analysis_status in ('ready','pending','failed','disabled')),
  status text not null default 'visible' check (status in ('visible','hidden'))
);
create index articles_recent_idx on public.articles (published_at desc nulls last, id desc);
create index articles_seen_idx on public.articles (first_seen_at desc, id desc);

create table public.article_countries (
  article_id uuid not null references public.articles(id) on delete cascade,
  country_code char(2) not null,
  role text not null check (role in ('occurrence','participant','background')),
  evidence jsonb not null default '[]',
  source text not null default 'analysis' check (source in ('analysis','source_query')),
  unique (article_id, country_code, role)
);
create index article_countries_country_idx on public.article_countries (country_code, article_id);

create table public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles(id) on delete cascade,
  content_hash text not null,
  model text not null,
  prompt_version text not null,
  relation_version text not null,
  status text not null check (status in ('succeeded','failed','validation_failed')),
  input_tokens int,
  output_tokens int,
  error_code text,
  result_json jsonb,                          -- validated AI response (succeeded only)
  validation_issues jsonb not null default '[]',
  created_at timestamptz not null default now()
);
-- No duplicate successful analysis for the same input + versions.
create unique index analysis_runs_success_uq on public.analysis_runs (article_id, content_hash, model, prompt_version, relation_version)
  where status = 'succeeded';
alter table public.articles add constraint articles_latest_analysis_fk
  foreign key (latest_analysis_id) references public.analysis_runs(id);

create table public.article_localizations (
  article_id uuid not null references public.articles(id) on delete cascade,
  analysis_id uuid not null references public.analysis_runs(id) on delete cascade,
  language text not null,
  translated_title text not null,
  summary_json jsonb not null,
  translated_excerpt text,
  unique (analysis_id, language)
);

create table public.article_entities (
  analysis_id uuid not null references public.analysis_runs(id) on delete cascade,
  entity_id text not null references public.entities(id),
  role text not null check (role in ('subject','object','participant','background')),
  evidence_json jsonb not null default '[]'
);

create table public.article_matches (
  analysis_id uuid not null references public.analysis_runs(id) on delete cascade,
  target_entity_id text not null references public.entities(id),
  relation_type text not null check (relation_type in ('direct','indirect','none','insufficient')),
  relevance text not null check (relevance in ('high','medium','low')),
  importance text not null check (importance in ('high','normal')),
  explanation jsonb not null,
  evidence_json jsonb not null default '[]',
  kb_relation_ids text[] not null default '{}',
  validation_status text not null check (validation_status in ('passed','failed')),
  primary key (analysis_id, target_entity_id)
);
create index article_matches_target_idx on public.article_matches (target_entity_id, analysis_id);

create table public.story_clusters (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  canonical_event_json jsonb not null,
  facts jsonb not null default '{}',          -- normalised fact → novelty key
  occurred_at date,
  last_material_update_at timestamptz not null default now()
);
create index story_clusters_key_idx on public.story_clusters (event_key);

create table public.cluster_members (
  cluster_id uuid not null references public.story_clusters(id) on delete cascade,
  article_id uuid not null unique references public.articles(id) on delete cascade,
  novelty_key text not null,
  novelty_status text not null check (novelty_status in ('base','new_fact','repeat'))
);

-- ───────────────────────── Users ─────────────────────────
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_language text not null default 'ko' check (display_language in ('ko','en')),
  timezone text not null default 'Asia/Seoul'
);

create table public.interests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_id text not null references public.entities(id),
  include_indirect boolean not null default true,
  high_importance_only boolean not null default false,
  notifications_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, entity_id)
);
create index interests_user_idx on public.interests (user_id, created_at desc);

create table public.feed_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  matched_interest_ids uuid[] not null,
  analysis_id uuid not null references public.analysis_runs(id),
  created_at timestamptz not null default now(),
  unique (user_id, article_id)
);
create index feed_items_user_idx on public.feed_items (user_id, created_at desc, id desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  article_id uuid not null references public.articles(id) on delete cascade,
  matched_interest_ids uuid[] not null,
  reason_snapshot jsonb not null,             -- {ko,en,entities:[{interest_id,entity_id,type}]}
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, event_key),
  unique (user_id, article_id)                -- re-analysis of the same article never re-notifies
);
create index notifications_user_idx on public.notifications (user_id, created_at desc, id desc);

-- ───────────────────────── Markets ─────────────────────────
create table public.instruments (
  id text primary key,
  entity_id text references public.entities(id),
  country_code char(2) not null,
  exchange text not null,
  exchange_timezone text not null,
  symbol text not null,
  provider text not null,
  provider_symbol text not null,
  name_ko text not null,
  name_en text not null,
  note_ko text,
  note_en text,
  currency char(3) not null,
  instrument_type text not null check (instrument_type in ('stock','etf','index')),
  price_basis text not null check (price_basis in ('close_unadjusted','close_adjusted')),
  supported boolean not null default false,
  unique (provider, provider_symbol, exchange)
);

create table public.market_bars (
  instrument_id text not null references public.instruments(id) on delete cascade,
  trading_date date not null,
  interval text not null default '1d' check (interval = '1d'),
  close numeric not null check (close > 0),
  price_basis text not null,
  provider text not null,
  fetched_at timestamptz not null default now(),
  unique (instrument_id, trading_date, interval, price_basis)
);

-- ───────────────────────── Ops ─────────────────────────
create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null unique,               -- e.g. analyze:<article_id>:<content_hash>:<prompt_version>
  type text not null,
  status text not null default 'pending'
    check (status in ('pending','processing','succeeded','retry_wait','dead','skipped_budget')),
  attempts int not null default 0,
  lease_owner text,
  lease_until timestamptz,
  next_retry_at timestamptz not null default now(),
  payload_ref text not null,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index processing_jobs_claim_idx on public.processing_jobs (status, next_retry_at, lease_until);

create table public.pipeline_runs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  cursor_before text,
  cursor_after text,
  counts_json jsonb not null default '{}',
  status text not null default 'running' check (status in ('running','succeeded','partial','failed'))
);

create table public.source_cursors (
  source text primary key,
  cursor text not null,
  updated_at timestamptz not null default now()
);

create table public.usage_daily (
  day date not null,
  provider text not null,
  reserved_articles int not null default 0,
  completed_articles int not null default 0,
  reserved_tokens int not null default 0,
  used_tokens int not null default 0,
  primary key (day, provider)
);

-- ───────────────────────── RLS ─────────────────────────
alter table public.countries enable row level security;
alter table public.entities enable row level security;
alter table public.entity_aliases enable row level security;
alter table public.entity_relations enable row level security;
alter table public.articles enable row level security;
alter table public.article_countries enable row level security;
alter table public.analysis_runs enable row level security;
alter table public.article_localizations enable row level security;
alter table public.article_entities enable row level security;
alter table public.article_matches enable row level security;
alter table public.story_clusters enable row level security;
alter table public.cluster_members enable row level security;
alter table public.profiles enable row level security;
alter table public.interests enable row level security;
alter table public.feed_items enable row level security;
alter table public.notifications enable row level security;
alter table public.instruments enable row level security;
alter table public.market_bars enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.pipeline_runs enable row level security;
alter table public.source_cursors enable row level security;
alter table public.usage_daily enable row level security;

-- Public reads
create policy countries_read on public.countries for select using (true);
create policy entities_read on public.entities for select using (active);
create policy aliases_read on public.entity_aliases for select using (true);
create policy relations_read on public.entity_relations for select using (approved and not synthetic);
create policy articles_read on public.articles for select using (status = 'visible');
create policy article_countries_read on public.article_countries for select
  using (exists (select 1 from public.articles a where a.id = article_id and a.status = 'visible'));
create policy analysis_read on public.analysis_runs for select
  using (status = 'succeeded' and exists (select 1 from public.articles a where a.latest_analysis_id = id and a.status = 'visible'));
create policy localizations_read on public.article_localizations for select using (true);
create policy article_entities_read on public.article_entities for select using (true);
create policy matches_read on public.article_matches for select using (validation_status = 'passed');
create policy instruments_read on public.instruments for select using (true);
create policy bars_read on public.market_bars for select using (true);

-- Owner-only personal data
create policy profiles_own on public.profiles for select using (auth.uid() = user_id);
create policy profiles_upd on public.profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy interests_sel on public.interests for select using (auth.uid() = user_id);
create policy interests_ins on public.interests for insert with check (auth.uid() = user_id);
create policy interests_upd on public.interests for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy interests_del on public.interests for delete using (auth.uid() = user_id);
create policy feed_sel on public.feed_items for select using (auth.uid() = user_id);
create policy notif_sel on public.notifications for select using (auth.uid() = user_id);
create policy notif_upd on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Users may only flip read_at on their notifications, and only edit settings on interests.
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke update on public.interests from anon, authenticated;
grant update (include_indirect, high_importance_only, notifications_enabled) on public.interests to authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (display_language, timezone) on public.profiles to authenticated;

-- ───────────────────────── Triggers ─────────────────────────
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.enforce_interest_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.interests where user_id = new.user_id) >= 10 then
    raise exception 'INTEREST_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.entities e where e.id = new.entity_id and e.active and e.followable) then
    raise exception 'ENTITY_NOT_FOLLOWABLE' using errcode = 'P0002';
  end if;
  return new;
end $$;
create trigger interests_limit before insert on public.interests
  for each row execute function public.enforce_interest_limit();

-- ───────────────────────── Personal read helper (RLS applies: security invoker) ─────────────────────────
-- Feed filtered by the caller's *current* interests (unfollowed targets drop out).
create function public.my_feed(p_entity_id text, p_before_t timestamptz, p_before_id uuid, p_limit int)
returns table (id uuid, article_id uuid, matched_interest_ids uuid[], analysis_id uuid, created_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select f.id, f.article_id,
         array(select x from unnest(f.matched_interest_ids) x where x in (select i.id from interests i where i.user_id = auth.uid())),
         f.analysis_id, f.created_at
  from feed_items f
  where f.user_id = auth.uid()
    and f.matched_interest_ids && array(select i.id from interests i where i.user_id = auth.uid()
                                        and (p_entity_id is null or i.entity_id = p_entity_id))
    and (p_before_t is null or (f.created_at, f.id) < (p_before_t, p_before_id))
  order by f.created_at desc, f.id desc
  limit least(greatest(p_limit, 1), 51);
$$;

-- ───────────────────────── Worker functions (service_role only) ─────────────────────────
create function public.claim_jobs(p_owner text, p_type text, p_limit int, p_lease_seconds int)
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
      order by next_retry_at
      limit p_limit
      for update skip locked)
  returning j.*;
$$;

-- Atomic budget reservation (TRD §16.1). Returns false when the day's caps would be exceeded.
create function public.reserve_usage(p_provider text, p_articles int, p_tokens int, p_max_articles int, p_max_tokens int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  insert into usage_daily (day, provider) values ((now() at time zone 'utc')::date, p_provider)
    on conflict do nothing;
  update usage_daily
     set reserved_articles = reserved_articles + p_articles,
         reserved_tokens = reserved_tokens + p_tokens
   where day = (now() at time zone 'utc')::date and provider = p_provider
     and reserved_articles + p_articles <= p_max_articles
     and reserved_tokens + p_tokens <= p_max_tokens
  returning true into ok;
  return coalesce(ok, false);
end $$;

-- Settle a reservation with actual usage (refunds the difference).
create function public.settle_usage(p_provider text, p_reserved_tokens int, p_used_tokens int, p_completed boolean)
returns void
language sql security definer set search_path = public as $$
  update usage_daily
     set reserved_tokens = greatest(reserved_tokens - p_reserved_tokens + p_used_tokens, 0),
         used_tokens = used_tokens + p_used_tokens,
         completed_articles = completed_articles + case when p_completed then 1 else 0 end,
         reserved_articles = reserved_articles - case when p_completed then 0 else 1 end
   where day = (now() at time zone 'utc')::date and provider = p_provider;
$$;

-- Idempotent feed/notification write (TRD §7.4). Decisions are computed in lib/pipeline/delivery.ts;
-- this re-checks current interest settings inside the transaction (unfollow race) and relies on
-- unique constraints so retries and duplicate runs never multiply rows.
create function public.apply_delivery(p_feed jsonb, p_notifications jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; ids uuid[]; n_feed int := 0; n_notif int := 0; c int;
begin
  for r in select * from jsonb_array_elements(coalesce(p_feed, '[]')) loop
    select array_agg(i.id) into ids from interests i
     where i.user_id = (r->>'user_id')::uuid
       and i.id = any (select jsonb_array_elements_text(r->'interest_ids')::uuid);
    continue when ids is null;
    insert into feed_items (user_id, article_id, matched_interest_ids, analysis_id)
    values ((r->>'user_id')::uuid, (r->>'article_id')::uuid, ids, (r->>'analysis_id')::uuid)
    on conflict (user_id, article_id) do update
      set matched_interest_ids = excluded.matched_interest_ids, analysis_id = excluded.analysis_id;
    n_feed := n_feed + 1;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_notifications, '[]')) loop
    select array_agg(i.id) into ids from interests i
     where i.user_id = (r->>'user_id')::uuid and i.notifications_enabled
       and i.id = any (select jsonb_array_elements_text(r->'interest_ids')::uuid);
    continue when ids is null;
    insert into notifications (user_id, event_key, article_id, matched_interest_ids, reason_snapshot)
    values ((r->>'user_id')::uuid, r->>'event_key', (r->>'article_id')::uuid, ids, r->'reason')
    on conflict do nothing;
    get diagnostics c = row_count;
    n_notif := n_notif + c;
  end loop;
  return jsonb_build_object('feed', n_feed, 'notifications', n_notif);
end $$;

revoke all on function public.claim_jobs(text, text, int, int) from public, anon, authenticated;
revoke all on function public.reserve_usage(text, int, int, int, int) from public, anon, authenticated;
revoke all on function public.settle_usage(text, int, int, boolean) from public, anon, authenticated;
revoke all on function public.apply_delivery(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.claim_jobs(text, text, int, int) to service_role;
grant execute on function public.reserve_usage(text, int, int, int, int) to service_role;
grant execute on function public.settle_usage(text, int, int, boolean) to service_role;
grant execute on function public.apply_delivery(jsonb, jsonb) to service_role;
