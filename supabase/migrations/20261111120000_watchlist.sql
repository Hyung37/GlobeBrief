-- 관심 국가·관심 종목(워치리스트). 화면 개인화용이며 뉴스 알림용 interests(엔티티 기반)와 별개다.
-- 형식 검사는 앱(lib/watchlist.ts)과 아래 check 제약 둘 다에서 한다. 한도(국가 20·종목 30)는 앱에서 센다.
create table public.watchlist_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('country', 'stock')),
  target text not null check (
    (kind = 'country' and target ~ '^[A-Z]{2}$')
    or (kind = 'stock' and target ~ '^((KOSPI|KOSDAQ):[0-9A-Z]{6}|US:[A-Z][A-Z0-9.]{0,9})$')
  ),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target)
);
create index watchlist_items_user_idx on public.watchlist_items (user_id, created_at);

alter table public.watchlist_items enable row level security;
create policy watchlist_sel on public.watchlist_items for select using (auth.uid() = user_id);
create policy watchlist_ins on public.watchlist_items for insert with check (auth.uid() = user_id);
create policy watchlist_del on public.watchlist_items for delete using (auth.uid() = user_id);

-- 기본 권한이 없으므로 명시적으로 준다 (20261104000000_explicit_grants.sql). 수정(update)은 없다: 지우고 다시 넣는다.
grant select, insert, delete on public.watchlist_items to authenticated;
grant select, insert, update, delete on public.watchlist_items to service_role;
