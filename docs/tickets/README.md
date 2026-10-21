# 티켓 ↔ 요구사항 ↔ 검증

설치된 SDD 스킬 없이 TRD §12.3에 따라 Markdown으로 관리한다. 진행 상태는 `docs/STATUS.md`.

| 요구사항 | 구현 위치 | 자동 검증 |
| --- | --- | --- |
| FR-01 지구본 | `components/globe/GlobeCanvas.tsx`, `GlobeView.tsx` | e2e: SC-01, WebGL 대체 |
| FR-02 검색·키보드 | `CountrySearch.tsx` (combobox) | e2e: SC-01 |
| FR-03 뉴스 목록·상세 | `app/api/news/*`, `CountryPanel.tsx`, `ArticleDetailClient.tsx` | e2e: API contract, detail |
| FR-04 요약 | `services/ai/app/analyzer.py`, `prompts/article_v1.md` | pytest; `validate.test.ts` |
| FR-05 번역 | 같은 계약의 translations | `validate.test.ts` (title_only 전체 번역 금지), e2e detail |
| FR-06 로그인·관심 | `app/api/me/interests/*`, migration RLS, `app/interests` | `demo-flow.test.ts`; **live RLS 미검증** |
| FR-07 직접·간접 | `lib/pipeline/validate.ts`, `services/ai/app/validate.py` | `validate.test.ts`, pytest, `demo-flow.test.ts` SC-02/03 |
| FR-08 피드 | `lib/pipeline/delivery.ts`, `my_feed()` | `delivery.test.ts`, e2e |
| FR-09 알림 | `delivery.ts`, `apply_delivery()` | `delivery.test.ts`, `demo-flow.test.ts`, e2e |
| FR-10 시장 정보 | `app/api/markets*`, `alphavantage.ts` | `providers-retry.test.ts` |
| FR-11 가격 그래프·기사 시점 | `PriceChart.tsx`, `lib/market/timing.ts` | `market-timing.test.ts` |
| FR-12 상태 표시 | `components/shared/ui.tsx` `StateBox` | e2e (미지원 국가, WebGL, 배너) |
| FR-13 사건 묶음 | `lib/pipeline/cluster.ts` | `cluster-aliases.test.ts`, `demo-flow.test.ts` |
| FR-14 기간별 정리본 | — | M2, 미착수 |

| 시나리오 | 검증 |
| --- | --- |
| SC-01 일본 탐색 | e2e `SC-01`, `rapid country switch` |
| SC-02 삼성전자 간접 연결 | `demo-flow.test.ts`, e2e `SC-02`, `validate.test.ts` (관계 없는 간접 거부) |
| SC-03 한국의 대미 지원 | `demo-flow.test.ts` SC-03 (이란은 background) |
| SC-04 별칭·동명이 | `cluster-aliases.test.ts` keywordMatches, fixture `demo-samsung-group` |
| SC-05 계정 분리 | `delivery.test.ts` SC-05 (규칙), **live RLS 두 계정 검사 미실행** |
| SC-06 지연·실패·시연 | e2e 배너, `pending`/`failed` fixture, 409 DEMO_MODE, ai-client 오류 분류 |
