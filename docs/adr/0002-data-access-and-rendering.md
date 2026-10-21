# ADR 0002 — 데이터 접근·렌더링 구조

상태: 채택 · 2026-10-14

## 결정
1. **Supabase(PostgreSQL+Auth)** 단일 DB. 기존 저장소가 없어 TRD 기본안을 따름. Neon 등 두 번째 DB는 붙이지 않는다.
2. **Repository 경계**: `PublicRepository`(공개 읽기)와 `PersonalRepository`(세션 사용자 전용). demo/live 구현을 같은 인터페이스로 교체.
3. **demo 개인 데이터는 브라우저 전용**: 서버는 `/api/me/*`에 409 `DEMO_MODE`를 반환. 공유 서버에 고정 사용자 ID로 저장하지 않는다. demo 브라우저 저장소도 서버와 **같은** 규칙 함수(`decideDelivery`, `assignCluster`)를 실행한다.
4. **피드·알림 결정은 TS 순수 함수, 기록은 DB 함수**: `apply_delivery`가 트랜잭션 안에서 최신 관심 설정을 재확인하고 UNIQUE 제약으로 멱등성을 보장한다.
5. **Next.js 16 `cacheComponents` 끔**: 모든 데이터는 Route Handler에서 요청 시점에 읽는다. 공개 응답은 짧은 `max-age`, 개인 응답은 `private, no-store`.
6. **지구본은 Client Component 내부 `next/dynamic({ssr:false})`**, 실패는 지구본 영역에 한정.
7. **TRD 대비 추가 열**: `articles.category`(분야 필터), `article_countries.source`(쿼리 기반 임시 국가 구분), `entities.name_ko/name_en/followable`, `notifications UNIQUE(user_id, article_id)`(재분석 시 재알림 방지), `story_clusters.facts`.
8. **알림 추가 규칙**: 반복 보도의 novelty가 관심 등록 이전에 처음 나온 경우 알림하지 않는다(`known_before_interest`). 등록 후 사용자가 처음 보는 '오래된 사건의 해설 기사'로 알림이 생기는 것을 막기 위함.
