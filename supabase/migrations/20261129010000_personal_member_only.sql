-- 개인 표에도 승인 여부를 건다 (2026-11-29 코드 검토).
-- 승인 대기 계정도 Supabase에 직접 로그인할 수 있다(공개 키 + 자기 비밀번호 — 승인 상태는 app_metadata 표시일 뿐).
-- 그러면 개인 표 정책이 "자기 행"만 확인해서 관심 대상을 넣을 수 있었고, 파이프라인이 그 관심으로 만든 알림의
-- 이유(reason_snapshot = 회원 전용 AI 설명)와 피드를 읽을 수 있었다 — 20261118140000_member_approval.sql의 목적(회원만)과 어긋남.
-- 회원 전용 내용을 만들거나 읽는 정책에 public.is_member()를 더한다. 지우기(interests_del, watchlist_del)는 그대로 둔다.
-- 웹은 이미 서버에서 승인 회원만 /api/me/*를 쓰게 하므로(requireMember) 화면 동작은 바뀌지 않는다.
-- Checked by tests/unit/rls-policies.test.ts.

drop policy if exists interests_ins on public.interests;
create policy interests_ins on public.interests for insert with check (auth.uid() = user_id and public.is_member());
drop policy if exists interests_upd on public.interests;
create policy interests_upd on public.interests for update using (auth.uid() = user_id and public.is_member()) with check (auth.uid() = user_id and public.is_member());

drop policy if exists notif_sel on public.notifications;
create policy notif_sel on public.notifications for select using (auth.uid() = user_id and public.is_member());
drop policy if exists notif_upd on public.notifications;
create policy notif_upd on public.notifications for update using (auth.uid() = user_id and public.is_member()) with check (auth.uid() = user_id and public.is_member());

drop policy if exists feed_sel on public.feed_items;
create policy feed_sel on public.feed_items for select using (auth.uid() = user_id and public.is_member());

drop policy if exists watchlist_ins on public.watchlist_items;
create policy watchlist_ins on public.watchlist_items for insert with check (auth.uid() = user_id and public.is_member());
