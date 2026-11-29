# DATA_SOURCES (T00 기록)

마지막 확인: 2026-11-04 (시장 데이터·GDELT). "구현됨"은 코드가 있다는 뜻이고, "검증됨"은 실제 응답으로 확인했다는 뜻이다.

## 뉴스: GDELT DOC 2.0 API

| 항목 | 내용 |
| --- | --- |
| 상태 | 어댑터 구현됨 (`lib/providers/news/gdelt.ts`), **실제 기사 미검증** |
| 키 | 불필요 |
| 확보 범위 | URL, 제목, GDELT 수집 시각(seendate), 언어, 도메인, 보도 출처 국가. **본문 없음 → `title_only`** |
| 발행 시각 | 제공 안 됨 → `published_at = null`. seendate(GDELT가 처음 본 시각)는 **`articles.source_seen_at`에 저장**(11/14~)하고 발행 시각으로 보여 주지 않는다. 알림의 "늦게 들어온 옛 기사" 판단에만 쓴다(`published_at`이 있으면 그것이 우선). 이전에는 저장하지 않아 GDELT 기사의 알림이 전부 보류됐다 |
| sourcecountry | 언론사 국가. 사건 국가로 쓰지 않음. 국가 패널은 쿼리 대상 국가를 *임시*(source_query) 표시, 분석 후 교체 |
| 호출 제한 | 응답 문구: "Please limit requests to one every 5 seconds". 어댑터는 6초 간격, 제한 문구를 오류로 처리 |
| 수집 범위 | 쿼리당 최대 75건. 75건이면 `saturated=true` 기록 (누락 가능성) |
| 쿼리 방식 | 기업명이 아닌 주제(반도체·수출통제·관세·대미 투자 등) 쿼리 → 간접 기사 발견 가능 |

**2026-10-14 시도 결과**: curl 단건 요청 다수와 dry-run 1회(6개 쿼리) 결과, 영어 쿼리 1건은 `{}`(0건), 나머지는 rate-limit 문구. 한국어 쿼리 1건은 "OR clauses too long or too short" — 2글자 한국어 단어가 GDELT 최소 길이 미만. 따옴표 구문으로 수정했으나 재검증 전. Node fetch는 한 차례 연결 시간 초과(curl은 연결됨) — 실행 네트워크에서 재확인 필요.

**2026-11-04 재시도**: dry-run 1회(5개 쿼리) 결과 **0건** — 2개 `GDELT_RATE_LIMITED`, 3개 `fetch failed`. 직후 curl 단건도 HTTP 429. 연속 시도 후라 제한이 누적됐을 수 있음 → 간격을 두고 재시도, 11/6까지 계속 실패하면 대체 소스 결정(`docs/MVP_일정.md`).

**결론**: 한국어·영어 샘플 각 3건 확보(TRD §5.1-1) **미완료**. 다른 네트워크/시간대에서 `npm run pipeline -- --once --dry-run` 재실행 필요. 본문이 필요하면 발행처 RSS나 승인된 뉴스 API를 별도로 결정해야 한다(임의 URL 크롤러는 만들지 않음).

## 뉴스: 언론사 RSS (2026-11-15~, [ADR 0006](adr/0006-rss-news-source.md))

어댑터 `lib/providers/news/rss.ts` (테스트 `tests/unit/rss.test.ts`). `NEWS_PROVIDER=rss,gdelt`로 GDELT와 함께 쓴다. 키 없음. 제목·링크·발행 시각·피드 요약문·이미지 링크만 저장하고 기사 페이지는 가져오지 않는다.

| 언론사 | 피드 | 언어 | 분야 | 지구본 임시 국가 |
| --- | --- | --- | --- | --- |
| 연합뉴스 | `yna.co.kr/rss/economy.xml`, `international.xml`, `society.xml` | ko | 경제 / 국제·정치 / 사회 | KR / - / KR |
| 한국경제 | `hankyung.com/feed/economy`, `international`, `it` (요약문 없음 → 제목만) | ko | 경제 / 국제·정치 / 산업·기술 | KR / - / KR |
| 매일경제 | `mk.co.kr/rss/30100041/`(경제), `30300018/`(국제) | ko | 경제 / 국제·정치 | KR / - |
| Yonhap English | `en.yna.co.kr/RSS/news.xml` | en | 미지정 | KR |
| The Korea Herald | `koreaherald.com/rss/newsAll` | en | 미지정 | KR |
| BBC | `feeds.bbci.co.uk/news/business/rss.xml` | en | 경제 | - |
| CNBC | `cnbc.com/id/20910258/…`(Economy), `100727362/…`(International) | en | 경제 / 국제·정치 | US / - |

**2026-11-29 변경**: 분야는 피드로만 정해지는데 정치·사회로 지정된 피드가 없어 뉴스 화면의 국제·정치·사회 탭이 늘 비어 있었고, 산업·기술은 GDELT로만 들어와 GDELT가 막힌 뒤 새 기사가 없었다 → 국제 뉴스 피드 4개를 국제·정치로, 연합뉴스 사회·한국경제 IT 피드 추가(13개). 기존 국제 피드 기사는 `supabase/backfills/20261129_article_category.sql`로 다시 분류.

**2026-11-15 확인**: 11개 모두 HTTP 200·UTF-8. 첫 실제 수집 245건(ko 183·en 62), 발행 시각 245건 모두 있음, 요약문 201건. 시각 형식 `+0900`·`+09:00`·`GMT` 모두 처리.

## 시장: Alpha Vantage TIME_SERIES_DAILY

| 항목 | 내용 |
| --- | --- |
| 상태 | 어댑터 구현됨 (`lib/providers/market/alphavantage.ts`), **응답·DB 저장 검증됨 (2026-11-04)**: SPY·QQQ 각 100거래일(compact), 마지막 2026-11-03 (SPY 754.35, QQQ 685.28). 재실행 시 중복 없음 |
| 대상 | SPY (NYSE Arca, USD), QQQ (NASDAQ, USD) — "미국 시장 관련 ETF"로 표시, 지수로 부르지 않음 |
| 가격 기준 | 비수정 일별 종가 (`close_unadjusted`). 수정주가와 섞지 않음 |
| 시드 상태 | `supported=true` (2026-11-04, 응답 확인 후) |
| 한국 | KRX Open API로 지수 수집 (아래 절). 일본은 미지원 |
| 오류 처리 | 200 응답의 Note/Information 문구를 오류로 처리, 0·NaN 가격 저장 금지, 실패 시 기존 값 유지 |

## AI 모델: Anthropic

`docs/adr/0001-ai-provider.md`. 실제 호출 미검증.

## 관계 지식

- demo: `fixtures/demo/catalog.ts`의 7개 관계 모두 `synthetic=true` (1개는 만료 테스트용).
- live: **0건**. 시드는 관계를 넣지 않는다. 출처 URL·확인일·유효기간과 함께 사람이 승인해 입력해야 한다. 그 전에는 live 간접 연결이 생기지 않는다(검증 규칙상 관계 ID 필수).

## 지도

world-atlas (ISC, Natural Earth public domain). 지구본 국경은 촘촘한 1:5천만(50m, 241개 나라)을 지구본용으로 다듬은 `public/data/countries-globe.json`으로 그린다 — 1,000km² 미만 섬 조각 제외(나라의 가장 큰 땅은 유지), 날짜변경선을 넘는 고리 경도 잇기, 약 3km 단순화(`lib/globe/borders.ts`, `scripts/build-globe-borders.ts`). 원본 그대로는 브라우저가 10초 넘게 멈춘다. 선택 가능한 나라 목록은 110m 기준 177개 중 174개를 ISO alpha-2로 매핑한 그대로(`lib/data/countries.generated.json`). 매핑 불가(N. Cyprus, Somaliland, Kosovo)와 50m에만 있는 작은 나라·섬(싱가포르·홍콩 등 66개)은 국경만 표시하고 선택 불가.

지구 사진: NASA Blue Marble Next Generation (2004년 4월, 지형·해저 지형 포함, 21600×10800, public domain)을 `scripts/build-textures.py`로 8k·4k·2k WebP로 줄여 `public/textures`에 포함. 큰 화면은 8k, 휴대폰·8k 미지원 GPU는 4k, 그래픽 카드 없이 CPU로 그리는 환경은 2k만 쓴다(`lib/globe/texture.ts`).

## 지구본 레이어 (둘러보기 전용)

| 레이어 | 출처 | 키 | 서버 갱신 | 비고 |
| --- | --- | --- | --- | --- |
| 지진 | USGS 지진 피드(규모 4.5+, 7일) + ShakeMap 진도 등고선 | 없음 | 10분(피해 범위 1시간) | 공개 자료 |
| 위성 | CelesTrak 궤도 자료(TLE) | 없음 | 2시간 | 위치는 브라우저가 1초마다 계산(satellite.js) |
| 비행기(구독자 전용) | OpenSky Network `/states/all` | `OPENSKY_CLIENT_ID`·`OPENSKY_CLIENT_SECRET`(OAuth2, 서버 전용). 없으면 익명 | 15분 (계정·익명 같음) | 하루 크레딧 계정 4,000·익명 400, 전 세계 1회 4크레딧(공식 문서 2026-11-18 확인). **상업적 이용은 OpenSky에 별도 문의** — 실제 결제를 받는 구독 전에 라이선스 확인 |

`LAYERS_OFFLINE=1`이면 세 레이어 모두 외부 호출 없이 503을 돌려준다(E2E). 비행기는 그 전에 구독자 확인(401/403)을 먼저 한다.

## 시장: 한국 지수 (코스피·코스닥) — 출처 결정 (2026-10-28)

예측(ADR 0004)과 시장 정보에 필요. **결정: KRX Open API를 쓴다.** 어댑터 `lib/providers/market/krx.ts`(테스트 `tests/unit/krx.test.ts`), 키 `KRX_API_KEY`. 종목 `inst-kospi`(`kospi_dd_trd:코스피`)·`inst-kosdaq`(`kosdaq_dd_trd:코스닥`), `supported=true`. 날짜당 1회 호출이라 첫 실행은 150일(약 101거래일) 백필, 이후 마지막 저장일 다음 날부터. **2026-11-04 DB 저장 검증됨**: 각 101거래일, 재실행 시 중복 없음.

**2026-11-04 응답 검증됨** (임시 스크립트, DB 저장 없음):
- 절차: 인증키 발급 → API별 이용 신청(KOSPI·KOSDAQ 시리즈 일별시세정보) → 승인(신청 당일 승인, 사용기간 2026-11-04~2027-02-03, 갱신 필요). 승인 전에는 HTTP 401 `Unauthorized API Call`.
- 호출: `GET https://data-dbg.krx.co.kr/svc/apis/idx/kospi_dd_trd?basDd=YYYYMMDD` (코스닥은 `kosdaq_dd_trd`), 헤더 `AUTH_KEY`.
- 응답: `OutBlock_1[]`, 필드 `BAS_DD, IDX_CLSS, IDX_NM, CLSPRC_IDX, CMPPREVDD_IDX, FLUC_RT, OPNPRC_IDX, HGPRC_IDX, LWPRC_IDX, ACC_TRDVOL, ACC_TRDVAL, MKTCAP`. 지수 행은 `IDX_NM`이 `코스피`·`코스닥`인 행(값은 문자열).
- 2026-11-03: 코스피 5648.79(-3.59%), 코스닥 704.39(-4.08%). 11-04 15:40(KST, 장 마감 10분 후)에는 11-04 데이터 0행 → 당일 저녁 이전에는 없음. 08:00 갱신은 아직 미확인(11-05 아침 확인).

| 후보 | 비용 | 장점 | 걸리는 점 |
| --- | --- | --- | --- |
| **KRX Open API** ([openapi.krx.co.kr](https://openapi.krx.co.kr/contents/OPP/INFO/service/OPPINFO004.cmd), **채택**) | 이용 승인 완료 | 거래소 공식. KOSPI·KOSDAQ 시리즈 일별시세(2010-01-04~). 매일 08:00(KST) 갱신으로 알려짐 → 장 시작 전 전날 종가 확보 | 실제 갱신 시각·호출 한도·이용 조건 확인 필요 |
| 공공데이터포털 금융위원회_지수시세정보 ([data.go.kr/data/15094807](https://www.data.go.kr/data/15094807/openapi.do), 예비) | 무료 | 정부 공식, 개인 신청, 자동승인, 개발계정 10,000건 | **기준일 다음 영업일 13시 이후** 갱신. 공공누리 제4유형(출처표시·상업적 이용금지·변경금지). KRX가 막히면 채점용으로 사용 |
| 한국은행 ECOS 주식시장(일) (802Y001로 알려짐) | 무료 | 회원가입 즉시 인증키 | 갱신 시점·항목 미확인 |
| 한국투자증권 KIS Developers | 무료로 알려짐(미확인) | 장중·당일 지수까지 조회 | 증권 계좌 개설 필요, 증권사 시세 재표시 조건 미확인 → 쓰지 않음 |
| pykrx 등 스크래핑 라이브러리 | 무료 | 키 불필요 | 비공식(KRX·네이버 스크래핑), 이용 조건 위반 소지 → **live에 쓰지 않는다** |

**갱신 시점이 예측에 주는 영향:** KRX가 08:00에 갱신되면 거래일 D 아침(08:00~09:00) 예측 때 D-1 종가까지 쓸 수 있다. D의 채점은 D+1 08:00 이후. 갱신 시각이 다르면 ADR 0004의 실행 시간을 고친다.

Alpha Vantage의 한국 지수 지원은 확인되지 않았다.


## 화면 시세 (2026-11-11, globe-test 이식) — `lib/quotes/`

예측·채점용 DB 시세(`market_bars`, `npm run markets:refresh`)와 별개로, 화면은 서버에서 직접 받아 보여준다. 키는 서버 전용(`KRX_API_KEY`, `ALPHA_VANTAGE_API_KEY`), 실패하면 오류를 그대로 표시하고 값을 지어내지 않는다.

| 항목 | 출처 | 비고 |
| --- | --- | --- |
| 코스피·코스닥 | KRX Open API 지수 일별시세 | 위 절과 같음 |
| 한국 개별 종목 (`KOSPI:005930` 형식) | KRX Open API **유가증권·코스닥 일별매매정보** | **지수와 별도 이용 신청·승인 필요(미확인)**. 3개월 첫 조회는 날짜별 호출이라 느림 |
| SPY·QQQ·미국 개별 종목 (`US:AAPL`) | Alpha Vantage 일별 | 무료 하루 25회를 `markets:refresh`와 **같이 쓴다**. 종목별 하루 1회만 받고 `data/us-cache/`에 저장, 사용량은 `data/av-usage.json` |
| 원/달러 환율 (`FX:USDKRW`) | Alpha Vantage FX_DAILY | 일별 |
| 종목 검색 목록 | 한국: KRX 최근 거래일 전 종목 / 미국: nasdaqtrader.com 공개 심볼 목록(키 불필요, `data/us-symbols.json`) | 검색은 브라우저에서 |

- `data/`는 git에 올리지 않는다. 배포 환경(서버리스)에서는 이 파일 캐시가 유지되지 않으므로 배포 전 DB 저장으로 옮겨야 한다.
- `QUOTES_OFFLINE=1`이면 외부 호출 없이 "시세 조회 꺼짐"을 돌려준다(E2E).
- **실제 키로 이식 후 동작 확인: 미실시(2026-11-11, 이 작업 폴더에 `.env.local` 없음).**
- 시연 모드 화면에는 가상 기사·가상 시세를 보여주지 않는다(위 시장 시세는 실제 값).
