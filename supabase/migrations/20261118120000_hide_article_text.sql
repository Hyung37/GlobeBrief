-- 언론사 기사 본문(피드 요약문)을 공개 Data API로 읽지 못하게 한다 (저작권 — lib/news/display.ts).
-- 공개 키(anon)는 브라우저에 있으므로, 화면에서 숨겨도 표 권한이 열려 있으면 누구나 본문을 받을 수 있다.
-- 표 전체 select를 거두고 text를 뺀 칸만 다시 연다. 파이프라인(service_role)은 그대로 본문을 읽고 쓴다.
-- 적용 순서: 본문을 읽지 않는 웹 코드를 먼저 배포한 뒤 이 SQL을 실행한다. Checked by tests/unit/grants.test.ts.
revoke select on public.articles from anon, authenticated;
grant select (
  id, canonical_url, url_hash, source, source_country, original_language, category, title,
  published_at, first_seen_at, updated_at, content_hash, analysis_basis, latest_analysis_id,
  analysis_status, status, image_url, source_seen_at
) on public.articles to anon, authenticated;
