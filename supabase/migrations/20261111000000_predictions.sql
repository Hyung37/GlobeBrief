-- Next-session direction forecasts and their scores (docs/adr/0004-next-day-prediction.md).
-- Written by the worker (service_role) only; readable by everyone (experimental, no personal data).

create table public.predictions (
  id uuid primary key default gen_random_uuid(),
  instrument_id text not null references public.instruments(id),
  market text not null check (market in ('KR','US')),
  target_date date not null,
  prob_up numeric(5,2) not null check (prob_up >= 0 and prob_up <= 100),
  direction text not null check (direction in ('up','down')),
  rationale jsonb not null,
  evidence_article_ids uuid[] not null default '{}',
  news_count int not null default 0,
  input_snapshot jsonb not null default '{}',
  model text not null,
  prompt_version text not null,
  market_open_at timestamptz not null,
  created_at timestamptz not null default now(),
  before_open boolean not null,
  score_status text not null default 'pending' check (score_status in ('pending','scored','no_session')),
  reference_date date,
  reference_close numeric,
  actual_close numeric,
  actual_direction text check (actual_direction in ('up','down','flat')),
  hit boolean,
  scored_at timestamptz,
  unique (instrument_id, target_date)
);
create index predictions_target_idx on public.predictions (target_date desc, instrument_id);

-- The database clock decides whether a forecast was stored before the open; clients cannot
-- backdate it.
create function public.predictions_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.created_at := now();
  new.before_open := now() < new.market_open_at;
  return new;
end $$;
create trigger predictions_stamp before insert on public.predictions
  for each row execute function public.predictions_stamp();

-- A stored forecast is never changed; only the scoring columns may be filled in later.
create function public.predictions_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.instrument_id, new.market, new.target_date, new.prob_up, new.direction, new.rationale,
      new.evidence_article_ids, new.news_count, new.input_snapshot, new.model, new.prompt_version,
      new.market_open_at, new.created_at, new.before_open)
     is distinct from
     (old.instrument_id, old.market, old.target_date, old.prob_up, old.direction, old.rationale,
      old.evidence_article_ids, old.news_count, old.input_snapshot, old.model, old.prompt_version,
      old.market_open_at, old.created_at, old.before_open) then
    raise exception 'PREDICTION_IMMUTABLE' using errcode = 'P0003';
  end if;
  return new;
end $$;
create trigger predictions_immutable before update on public.predictions
  for each row execute function public.predictions_immutable();

alter table public.predictions enable row level security;
create policy predictions_read on public.predictions for select using (true);

grant select on public.predictions to anon, authenticated;
grant select, insert, update, delete on public.predictions to service_role;
revoke all on function public.predictions_stamp() from public, anon, authenticated;
revoke all on function public.predictions_immutable() from public, anon, authenticated;
