# DATA_SOURCES (T00 기록)

마지막 확인: 2026-10-14. "구현됨"은 코드가 있다는 뜻이고, "검증됨"은 실제 응답으로 확인했다는 뜻이다.

## 뉴스: GDELT DOC 2.0 API

| 항목 | 내용 |
| --- | --- |
| 상태 | 어댑터 구현됨 (`lib/providers/news/gdelt.ts`), **실제 기사 미검증** |
| 키 | 불필요 |
| 확보 범위 | URL, 제목, GDELT 수집 시각(seendate), 언어, 도메인, 보도 출처 국가. **본문 없음 → `title_only`** |
| 발행 시각 | 제공 안 됨 → `published_at = null`. seendate는 `seen_at`으로만 기록하고 발행 시각으로 쓰지 않는다 |
| sourcecountry | 언론사 국가. 사건 국가로 쓰지 않음. 국가 패널은 쿼리 대상 국가를 *임시*(source_query) 표시, 분석 후 교체 |
| 호출 제한 | 응답 문구: "Please limit requests to one every 5 seconds". 어댑터는 6초 간격, 제한 문구를 오류로 처리 |
| 수집 범위 | 쿼리당 최대 75건. 75건이면 `saturated=true` 기록 (누락 가능성) |
| 쿼리 방식 | 기업명이 아닌 주제(반도체·수출통제·관세·대미 투자 등) 쿼리 → 간접 기사 발견 가능 |

**2026-10-14 시도 결과**: curl 단건 요청 다수와 dry-run 1회(6개 쿼리) 결과, 영어 쿼리 1건은 `{}`(0건), 나머지는 rate-limit 문구. 한국어 쿼리 1건은 "OR clauses too long or too short" — 2글자 한국어 단어가 GDELT 최소 길이 미만. 따옴표 구문으로 수정했으나 재검증 전. Node fetch는 한 차례 연결 시간 초과(curl은 연결됨) — 실행 네트워크에서 재확인 필요.

**결론**: 한국어·영어 샘플 각 3건 확보(TRD §5.1-1) **미완료**. 다른 네트워크/시간대에서 `npm run pipeline -- --once --dry-run` 재실행 필요. 본문이 필요하면 발행처 RSS나 승인된 뉴스 API를 별도로 결정해야 한다(임의 URL 크롤러는 만들지 않음).

## 시장: Alpha Vantage TIME_SERIES_DAILY

| 항목 | 내용 |
| --- | --- |
| 상태 | 어댑터 구현됨 (`lib/providers/market/alphavantage.ts`), **미검증 (키 없음)** |
| 대상 | SPY (NYSE Arca, USD) — "미국 시장 관련 ETF"로 표시, S&P 500 지수로 부르지 않음 |
| 가격 기준 | 비수정 일별 종가 (`close_unadjusted`). 수정주가와 섞지 않음 |
| 시드 상태 | `supported=false`. 실제 응답·사용 조건 확인 후 true로 변경 |
| 한국·일본 | 미지원 (접근 가능성 미확인). UI에 미지원으로 표시 |
| 오류 처리 | 200 응답의 Note/Information 문구를 오류로 처리, 0·NaN 가격 저장 금지, 실패 시 기존 값 유지 |

## AI 모델: Anthropic

`docs/adr/0001-ai-provider.md`. 실제 호출 미검증.

## 관계 지식

- demo: `fixtures/demo/catalog.ts`의 7개 관계 모두 `synthetic=true` (1개는 만료 테스트용).
- live: **0건**. 시드는 관계를 넣지 않는다. 출처 URL·확인일·유효기간과 함께 사람이 승인해 입력해야 한다. 그 전에는 live 간접 연결이 생기지 않는다(검증 규칙상 관계 ID 필수).

## 지도

world-atlas `countries-110m.json` (ISC, Natural Earth public domain) 로컬 포함. 177개 다각형 중 174개를 ISO alpha-2로 매핑. 매핑 불가: N. Cyprus, Somaliland, Kosovo → 표시하되 선택 불가.

## 시장: 한국 지수 (코스피·코스닥) — 후보 조사 (2026-10-28)

예측(ADR 0004)과 시장 정보에 필요. **아직 키 발급·실제 응답 미검증.** 아래 내용은 웹 검색 기준이며 공식 문서로 다시 확인한다.

| 후보 | 장점 | 확인 필요 |
| --- | --- | --- |
| **KRX Open API** (openapi.krx.co.kr, 1순위) | 거래소 공식. 지수 일별시세(KRX·KOSPI·KOSDAQ) 제공. 매일 08:00(KST) 갱신으로 알려짐 → 한국 장 시작 전 전날 종가 확보 가능 | 서비스(카테고리)별 승인 필요·소요 기간, 개인 가입 가능 여부(사업자 필요하다는 서드파티 언급 있음), 호출 한도, 이용 조건 |
| **공공데이터포털 금융위원회 지수시세정보** (2순위) | 정부 공식, 개인 신청 가능 | 영업일 다음 날 13시 이후 개방(금융위 FAQ) → 예측 시점에 전날 종가 없음. 채점용으로는 사용 가능 |
| pykrx 등 스크래핑 라이브러리 | 키 불필요 | 비공식(KRX·네이버 스크래핑), 이용 조건 위반 소지 → **live에 쓰지 않는다** |

Alpha Vantage의 한국 지수 지원은 확인되지 않았다.

