# GlobeBrief 구현 계획서 · TRD / AI 개발 도구 전달용

작성일: 2026-10-14 · 문서 버전: 1.0

함께 읽을 파일: `GlobeBrief_기획서_PRD.md`

## 0. Claude Code / Codex 시작 지시문

아래 내용을 첫 요청으로 사용한다. 이 문서는 구현 지침이며 실제 코드를 작성·실행했다는 보고서가 아니다.

```text
첨부한 GlobeBrief_기획서_PRD.md와 GlobeBrief_구현계획서_TRD.md를 기준으로 개발하라.

1. 현재 작업 폴더, README, AGENTS.md, CLAUDE.md, package.json, 잠금 파일,
   기존 명세·티켓·코드·데이터 마이그레이션부터 확인한다.
2. 기존 프로젝트가 있으면 이를 확장한다. 이미 있는 앱을 새 앱으로 덮어쓰거나,
   다른 폴더에 중복 프로젝트를 만들지 않는다. 기존 비밀 값은 출력하지 않는다.
3. 이 문서의 초기 범위와 기본값을 적용하되, 기존 사용자 결정과 충돌하면 기록한다.
   되돌릴 수 있는 구현 선택은 스스로 결정하고, 과금·외부 계정·제공 범위의 중대한
   변경처럼 실제로 필요한 사항만 묶어서 사용자에게 확인한다.
4. PRD의 FR-01~FR-14, 시나리오 SC-01~SC-06을 티켓·테스트와 연결한다.
   제공된 문서로 확인되는 내용을 다시 인터뷰하지 않는다.
5. 실제 설치된 SDD 스킬이 있으면 활용한다. 없다면 동일한 문서·티켓 흐름을
   로컬 Markdown으로 진행한다. 없는 명령이나 도구의 실행 성공을 주장하지 않는다.
6. T00에서 데이터·계정·AI·배포 가능성을 점검한 후 T01부터 의존 순서대로 구현한다.
   한 번에 전부 생성하지 말고, 동작하는 작은 기능 단위로 구현·검증한다.
7. 외부 키가 없어도 M0 화면과 명시적인 시연 데이터 모드는 완성한다.
   실제 연동 모드에서는 실패를 시연 데이터로 바꾸지 않는다.
8. 관련성·권한·중복 처리 등 핵심 로직은 의미 있는 테스트를 먼저 작성한다.
   UI는 화면과 조작을 확인한다. 통과한 검사를 근거 없이 반복하지 않는다.
9. 티켓 완료 시 변경, 검증 결과, 미완료, 다음 작업을 docs/STATUS.md에 기록한다.
   실제 실행하지 못한 테스트·배포·API 연결은 완료라고 보고하지 않는다.
10. 최종 보고에는 실행 방법, 실제 지원 범위, 외부 설정, 테스트, 배포 상태를 포함한다.

먼저 현재 상태를 짧게 보고하고, 작업 목록을 만든 뒤 가능한 구현을 계속 진행하라.
```

## 1. 설계 목표와 고정 경계

### 1.1 완성할 핵심 흐름

**실제 기사 수집 → 기사 내용 확보 범위 확인 → 요약·번역·대상 추출 → 관심 대상과의 관계 분석 → 근거 검증 → 계정별 피드·알림 → 지구본·상세·관련 시장 정보 확인**

지구본만 동작하면 M0, 실제 뉴스·AI·개인화·시장 데이터가 연결되고 수용 기준을 통과하면 M1이다. 시장 데이터가 막혔으면 뉴스 중심 부분 완료로 보고하고 M1 전체 완료로 바꾸지 않는다.

### 1.2 초기 제안 기본값

| 항목 | 기본값 |
| --- | --- |
| 국가 표시 | 전 세계, ISO 코드로 식별 |
| 뉴스 지원 대상 국가 | KR, US, JP. 발행국 제한이 아니라 사건·관련 국가 기준 |
| 기사·표시 언어 | ko, en. 언어 범위를 지구본 범위와 혼동하지 않음 |
| 관심 카탈로그 | 국가 3개, 기업 약 5개, 산업 약 3개, 사건 약 2개 |
| 수집 시도 | 15분 간격, 실행 지연 가능 |
| 화면 갱신 | 새 데이터 존재 여부를 기본 60초 간격 확인. 백그라운드 탭에서는 중지·완화 |
| 알림 전달 | 웹앱 안에서 조회. 웹 푸시는 M2 이후 |
| 관심당 과거 피드 | 등록 시점 이전 최근 7일, 과거 알림 생성 안 함 |
| 초기 시장 대상 | 실제 접근·표시 가능성이 확인된 1~3개, 종가 기준 허용 |
| 사용자 기본 시간대 | Asia/Seoul. DB 시각은 UTC |

## 2. 권장 기술 구성과 적용 기준

### 2.1 새 프로젝트의 기본안

| 영역 | 기본 기술 | 선택 이유 |
| --- | --- | --- |
| 웹·백엔드 | Next.js App Router + TypeScript + Route Handlers | 수업의 풀스택 구조와 연결하며 웹·일반 API를 함께 관리 |
| 스타일 | Tailwind CSS | 반응형 화면과 일관된 UI 구성 |
| 지구본 | react-globe.gl / Globe.GL + Three.js | 기존 데모 계열을 활용하여 국가 다각형·선택 구현 |
| 저장·인증 | Supabase PostgreSQL + Supabase Auth | DB와 계정 기능을 묶어 초기 운영 설정을 줄임 |
| DB 접근 | supabase-js, SQL migration | 사용자 쿼리에 RLS 적용, 제약·작업 함수는 SQL로 관리 |
| AI 서비스 | Python + FastAPI + Pydantic | AI 모듈의 입력·출력 검증과 추론 로직 분리 |
| 모델 호출 | LLMProvider 인터페이스 + 선택한 제공처의 공식 SDK | 모델·제공처 교체와 키 없는 시연을 분리 |
| 배치 작업 | 저장소의 Node/TypeScript 작업 스크립트 | 수집·분석 요청·DB 반영·알림 작업 관리 |
| 스케줄 | GitHub Actions schedule + 수동 workflow_dispatch | Vercel 요청 안에 장시간 배치를 넣지 않음 |
| 가격 그래프 | Recharts 또는 저장소의 기존 차트 라이브러리 | 일별 가격과 기사 시점 표시 |
| 검사 | TypeScript, ESLint, Vitest, pytest, Playwright | 웹·API·AI 계약·주요 이용 흐름 검증 |
| 배포 | 웹 Vercel, AI 서비스 Render 등 Python 호스팅, DB Supabase | 수업 자료의 웹/Python 분리 배포 구조 반영 |

**버전 정책:** 숫자를 임의로 최신 버전이라고 적지 않는다. 기존 잠금 파일을 우선하고, 신규 설치 시 공식 문서에서 호환되는 안정 버전을 확인하여 잠근다. Node는 해당 Next.js가 지원하는 LTS, Python은 선택한 SDK가 지원하는 3.11 이상 버전을 사용한다.

### 2.2 수업의 Neon 실습과의 관계

4주차 실습은 Next.js + Neon + raw SQL을 사용하고, 전체 기술스택 자료는 PostgreSQL·Supabase·ORM 등 대안을 설명한다. 이 계획은 계정까지 필요한 서비스에 맞춘 **Supabase 기본 제안**이다. 수업에서 모든 프로젝트에 Supabase가 필수라고 해석하지 않는다.

기존 저장소가 Neon이나 Prisma를 사용한다면 교체부터 하지 않는다. 동일한 저장소 인터페이스와 요구사항을 유지하며 기존 DB를 활용하고, 인증 구성을 추가하는 변경만 ADR로 정한다. DB를 두 개 동시에 붙이지 않는다.

### 2.3 AI 제공처 결정

T00에서 사용 가능한 API 계정·모델을 확인하고 제공처 하나를 선택하여 `docs/adr/0001-ai-provider.md`에 기록한다. 공식 SDK, 모델 식별자, 구조화 출력 지원, 입력·출력 한도, 비용 기준을 확인한다. 제공처가 정해지지 않아도 인터페이스·시연·검증 로직 개발은 진행한다.

Claude Code/Codex의 개발 도구 사용권과 서비스가 호출하는 모델 API의 사용권·과금은 별도다. 코딩 도구 구독만으로 웹앱의 사용자 요청이 자동 처리된다고 가정하지 않는다.

## 3. 시스템 구성과 책임

```mermaid
flowchart TB
    U["사용자 브라우저"] --> W["Next.js 웹·API"]
    W --> D["PostgreSQL·Auth"]
    S["스케줄 작업"] --> J["수집·처리 Worker"]
    J --> N["뉴스·시장 제공처"]
    J --> A["Python AI 서비스"]
    J --> D
    A --> L["선택한 AI 모델"]
```

- 브라우저: 지구본, 목록, 설정, 그래프, 알림 표시. 외부 비밀 키를 보유하지 않는다.
- Next.js: 입력 검증, 인증·소유권 확인, 사용자 단위 조회·수정. 읽기 요청이 새 수집이나 LLM 호출을 직접 일으키지 않는다.
- Worker: 소스별 수집, 재시도, 정규화, 분석 의뢰, 매칭·알림 반영. 사이트에 접속한 사용자가 없어도 실행한다.
- FastAPI: 승인된 텍스트·카탈로그·관계 자료를 받아 구조화 결과 반환. M1에서는 DB와 사용자 세션에 직접 접근하지 않는다.
- DB: 데이터·상태·고유 제약·작업 잠금·비용 카운터의 원본.
- 시장 데이터 갱신은 뉴스 스케줄과 분리한다. 종가 기본안은 일별 갱신이며, 15분마다 시세 API를 호출하지 않는다.

## 4. 운영 모드와 외부 준비물

### 4.1 모드 정의

| 모드 | 입력 | 저장·개인화 | 표시·완료 상태 |
| --- | --- | --- | --- |
| demo | 버전 관리된 가상 기사·관계·가격 | 로컬 저장소의 시연 관심 목록·읽음 상태 | 모든 화면에 ‘시연 데이터’. 서버는 시연 읽기 전용, M0로만 보고 |
| live + AI off | 실제 뉴스, AI 키 없음·분석 중단 | 실제 DB·계정 | 원문 메타데이터·기존 유효 분석만 제공. 새 분석은 pending/disabled |
| live + AI provider | 승인 소스·실제 모델 | 실제 DB·계정·작업 상태 | 실제 연동. 제공 범위를 검사하고 M1 완료 여부 판정 |

demo에서는 로그인 계정인 척하지 않는다. 공유 서버에 고정 사용자 ID를 써서 관심 정보를 저장하지 않는다. 브라우저 로컬 상태는 demo 전용 키를 쓰고, 로그아웃·모드 변경 시 실제 사용자 캐시와 섞이지 않게 한다. live에서 외부 연결이 실패해도 demo로 자동 전환하지 않는다.

### 4.2 환경변수 계약

값을 담지 않은 `.env.example`과 `services/ai/.env.example`을 구현 시 생성한다. README에는 값의 발급 위치·사용 프로세스·필수 모드를 설명한다.

| 이름 | 사용 위치 | 의미 |
| --- | --- | --- |
| DATA_MODE | 웹 서버·Worker | demo 또는 live |
| NEXT_PUBLIC_DATA_MODE | 브라우저 | 동일 모드 표시용 공개 값. 서버와 다르면 시작 검사 실패 |
| NEXT_PUBLIC_SUPABASE_URL | 웹 | DB/Auth 공개 주소 |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | 웹 | 공개용 키. 비밀 키와 구분 |
| SUPABASE_SERVICE_ROLE_KEY | Worker만 | 승인된 시스템 쓰기·배치 함수용 비밀 키 |
| AI_SERVICE_URL | Worker | AI 서비스 고정 주소 |
| AI_SERVICE_TOKEN | Worker·AI | 서비스 간 인증 비밀 |
| AI_MODE | AI 서비스 | off 또는 provider |
| AI_PROVIDER / AI_MODEL / AI_API_KEY | AI 서비스 | T00에서 고른 제공처·실제 모델·비밀 키 |
| NEWS_PROVIDER / NEWS_API_KEY | Worker | 승인 소스 설정과 필요 시 비밀 키 |
| MARKET_PROVIDER / ALPHA_VANTAGE_API_KEY / KRX_API_KEY | Worker·서버 API | 증시 데이터 제공처(Alpha Vantage·KRX Open API)와 키 |
| AI_MAX_ARTICLES_PER_RUN | Worker | 기본 20개 |
| AI_MAX_ARTICLES_PER_DAY | Worker | 기본 100개. 예약·완료 수를 함께 관리 |
| AI_DAILY_TOKEN_BUDGET | Worker·AI | 기본 100000 토큰 상한. 가격·모델에 맞춰 조정 |

글로브·국가 데이터는 소형 파일로 로컬 제공하고 출처·라이선스를 남긴다. 앱 실행마다 임의 CDN에서 필수 지도를 받아야만 동작하는 구조를 피한다.

### 4.3 사용자가 준비할 항목

새 로컬 저장소 또는 기존 저장소 경로, GitHub 접근, DB/Auth 프로젝트 설정, 모델 API 키, 시장 데이터 계정이 필요할 수 있다. 웹·AI 배포 대상도 확인한다. 키는 환경변수에 입력하며 문서·대화·스크린샷·Git에 적지 않는다. 이 항목이 없어도 M0·테스트·명세 작업은 진행한다.

## 5. 데이터 소스 검증: 구현 전 T00에서 수행

문서 작성 시 공식 자료를 확인한 **후보**이며, 실제 계정으로 응답·사용권·수집 품질을 검증한 결과는 아니다. T00 결과를 `docs/DATA_SOURCES.md`에 남긴다.

### 5.1 뉴스

우선 후보는 GDELT DOC API와 발행처가 공개한 RSS/승인된 뉴스 API다. GDELT는 기사 발견용 메타데이터를 제공하는 소스로 검토한다. 기사 목록 API가 모든 본문이나 본문 재배포 권한까지 제공한다고 가정하지 않는다.

소스마다 다음을 확인한다.

1. 한국어·영어 샘플 각 3건 이상으로 URL·제목·발행일·언어·발행처가 오는지 확인한다.
2. 본문/발췌/제목 중 무엇을 확보할 수 있는지 기록한다.
3. 발행 시각이 없으면 null로 남긴다. 수집 시각으로 발행 시각을 채우지 않는다.
4. 호출 제한·가용성·수집 범위·저장·표시 조건·마지막 확인일을 기록한다.
5. GDELT의 `sourcecountry`는 보도 출처 국가다. 관련 사건 국가 필터로 오용하지 않는다.
6. 직접 기업명 검색 외에 반도체 정책·수출 규제·국가 간 지원 등 주제 검색도 수집한다. 수집 단계에서 기업명을 필수로 하면 간접 기사 발견 기능을 구현할 수 없다.
7. 한국어 수집은 원문 언어와 결과를 직접 확인한다. 번역 인덱스 검색 결과라고 원문도 영어라고 단정하지 않는다.
8. 본문을 가져올 때는 승인된 제공처·RSS 범위만 사용한다. 임의 URL을 받는 범용 크롤러를 추가하지 않는다.

**분석 범위 값:** `full_text`, `excerpt`, `title_only`. 제목뿐이면 깊은 배경·간접 관계를 확정하지 않고 보류할 수 있어야 한다.

### 5.2 시장 데이터

후보: Alpha Vantage 등 공식 문서와 사용 조건이 있는 제공처. T00에서 실제 지원 종목·지수·거래소·기준일·통화·허용 표시 범위를 확인한다. 특정 제공처가 국내 주식과 모든 세계 지수를 제공한다고 가정하지 않는다.

- 최초 목표는 실제 데이터 최소 1종. 종가 데이터부터 연결한다.
- SPY 같은 ETF를 사용한다면 ‘미국 시장 관련 ETF’라고 표시한다. S&P 500 지수 자체로 이름을 바꾸지 않는다.
- 한국·일본 자산은 접근 가능성이 확인된 뒤 지원 목록에 넣는다. 미지원이면 명확히 표시한다.
- 무료 시세가 항상 실시간이라고 가정하지 않는다. Alpha Vantage 공식 문서는 실시간·지연 데이터의 별도 제공 조건을 설명한다.
- `instrument_id + exchange + provider_symbol` 매핑을 검증한다. 같은 티커를 다른 시장과 혼동하지 않는다.
- 일별 종가와 장중 가격을 섞지 않는다. 수정/비수정 가격 기준도 일관되게 기록한다.
- 샘플 가격과 실제 가격을 같은 그래프에 섞지 않는다.

### 5.3 관계 지식

기업-산업 소속, 사업 영역, 정책 적용 범위 등은 작은 검증 카탈로그로 시작한다. 관계마다 출처·확인일·유효 기간·조건을 보관한다. `삼성그룹 → 모든 계열사 → 모든 산업`처럼 넓게 자동 전파하지 않는다.

가상 시나리오용 관계는 `synthetic=true`로 관리하고 demo/test에서만 사용한다. 실제 알림은 승인된 관계 자료만 참조한다. LLM이 알고 있다고 주장하는 관계만으로 영구 지식 테이블을 만들지 않는다.

## 6. 데이터 모델

구현 시 SQL 마이그레이션을 작성한다. 아래는 논리 계약이며 모든 테이블에 불필요한 기능을 추가하라는 뜻은 아니다. ID는 UUID, 국가 코드는 ISO alpha-2, 언어는 BCP-47 기반, 시각은 timestamptz/UTC를 기본으로 한다.

| 테이블 | 주요 필드·제약 |
| --- | --- |
| countries | code PK, name_ko/en, centroid, news_supported. GeoJSON 코드 매핑을 별도 검증 |
| entities | id, type(country/company/industry/event/instrument), canonical_name, country_code?, active |
| entity_aliases | entity_id FK, language, alias, normalized_alias. 별칭이 여러 대상에 속할 수 있어 전역 유일 제약 금지 |
| entity_relations | id, from/to FK, relation_type, scope_json, evidence_url/text, verified_at, valid_from/to, approved, synthetic |
| articles | id, canonical_url, url_hash UNIQUE, source, source_country?, original_language, title, published_at?, first_seen_at, updated_at, content_hash, analysis_basis, text?, latest_analysis_id?, status |
| article_countries | article_id, country_code, role(occurrence/participant/background), evidence, UNIQUE(article_id,country_code,role) |
| analysis_runs | id, article_id, content_hash, model, prompt_version, relation_version, status, input/output_tokens, error_code?, created_at. 동일 입력·버전 중복 성공 방지 |
| article_localizations | article_id, analysis_id, language, translated_title, summary_json, translated_excerpt?, UNIQUE(analysis_id,language) |
| article_entities | analysis_id, entity_id, role, evidence_json. 배경 언급과 주요 주체 구분 |
| article_matches | analysis_id, target_entity_id, relation_type(direct/indirect/none/insufficient), relevance(high/medium/low), importance(high/normal), explanation, evidence_json, kb_relation_ids, validation_status |
| story_clusters | id, event_key, canonical_event_json, last_material_update_at. 높은 확신으로 같은 사건만 통합 |
| cluster_members | cluster_id, article_id UNIQUE, novelty_key, novelty_status. 새로운 사실의 근거를 포함 |
| profiles | user_id PK→auth.users, display_language, timezone |
| interests | id, user_id, entity_id, include_indirect, high_importance_only, notifications_enabled, created_at, UNIQUE(user_id,entity_id) |
| feed_items | id, user_id, article_id, matched_interest_ids, analysis_id, created_at, UNIQUE(user_id,article_id) |
| notifications | id, user_id, event_key, article_id, matched_interest_ids, reason_snapshot, read_at?, created_at, UNIQUE(user_id,event_key) |
| instruments | id, entity_id?, country_code, exchange, symbol, provider_symbol, currency, instrument_type, supported |
| market_bars | instrument_id, trading_date, interval, close, price_basis, provider, fetched_at, UNIQUE(instrument_id,trading_date,interval,price_basis) |
| processing_jobs | id, job_key UNIQUE, type, status, attempts, lease_owner?, lease_until?, next_retry_at, payload_ref, error_code? |
| pipeline_runs | id, source, started_at, ended_at, cursor_before/after, counts_json, status |
| usage_daily | day, provider, reserved/completed_articles, reserved/used_tokens, UNIQUE(day,provider) |

본문·발췌는 제공처에서 저장을 허용한 범위에서만 보관한다. 원문 전체 저장이 불가능하면 허용된 메타데이터·발췌·원문 링크로 제한한다.

### 6.1 필수 인덱스와 원자성

- 기사 최신순 조회: `(published_at DESC NULLS LAST, id DESC)` 및 수집 시각 대체 정렬키.
- 국가 뉴스: `article_countries(country_code, article_id)`.
- 관심·피드·알림: `user_id`와 생성 시각 인덱스.
- 작업: `(status, next_retry_at, lease_until)`.
- 매칭: `(target_entity_id, analysis_id)`.
- 알림 생성은 DB 함수/트랜잭션과 유일 제약으로 처리한다. 메모리의 ‘이미 보냄’ Set만으로 보장하지 않는다.
- Worker 작업 확보·비용 예약은 원자적 SQL 함수로 구현한다. 서비스 역할 전용이며 공개 역할에는 실행 권한을 주지 않는다.
- 과거 분석을 보존하되 사용자 화면은 articles.latest_analysis_id로 확정된 최신 유효 결과만 본다.

### 6.2 데이터 접근 권한

- 공개 조회: 표시 허용된 기사 메타데이터·분석 결과·국가·시장 데이터만 허용한다.
- profiles/interests/feed_items/notifications: `auth.uid() = user_id` 조건의 RLS와 API 인증을 함께 적용한다.
- 사용자 ID는 요청 본문을 신뢰하지 않고 검증된 세션에서 얻는다.
- 기사·관계·분석·작업·사용량 테이블의 쓰기는 Worker 등 시스템 역할만 허용한다.
- 승인되지 않은 관계, 원문 저장 제한 콘텐츠, 내부 로그는 공개 조회 대상에서 제외한다.
- 서비스 비밀 키는 Worker 환경에서만 사용하며, 사용자 API를 우회해서 개인 데이터를 읽는 데 사용하지 않는다.
- 회원 탈퇴 시 관심·피드·알림은 연쇄 삭제하도록 설계한다. 실제 탈퇴 UI는 로그인 기본 기능 이후 추가할 수 있다.

## 7. 뉴스 수집·분석·알림 파이프라인

### 7.1 작업 순서

1. Worker 실행 시 mode·필수 설정·소스 상태를 확인한다.
2. 소스별 cursor를 읽고 일부 겹치는 시간 범위로 조회한다. 최초 backfill은 최근 24시간 등 제한 범위로 시작한다.
3. 제공처별 페이지·결과 제한을 처리하고 포화 상태를 기록한다. 일부 누락 가능성을 숨기지 않는다.
4. URL 정규화 후 삽입한다. 추적 파라미터만 승인 목록으로 제거하고 기사 식별 파라미터는 보존한다.
5. 동일 URL·동일 content_hash·동일 분석 버전은 재분석하지 않는다. 같은 제목만으로 다른 기사를 삭제하지 않는다.
6. 분석 작업과 예산을 확보한다. lease가 만료된 실패 작업은 제한적으로 재시도한다.
7. AI 서비스에 기사·후보 카탈로그·관련 근거를 전달한다.
8. 구조·증거·대상·정책 적용 범위를 검증한다. 실패는 분석 대기/검토 상태로 남긴다.
9. 성공한 분석·번역·관련 국가·매칭을 저장하고 latest_analysis_id를 전환한다.
10. 높은 확신의 사건 묶음을 연결하고 관심 사용자별 피드를 upsert한다.
11. 현재 관심 설정·새 기사 조건·중복 조건을 확인하여 알림을 생성한다.
12. 수집·분석·알림 수와 오류·비용을 기록한다. 소스 cursor는 확보한 기사와 후속 작업이 안전하게 저장된 뒤 전진시킨다.

### 7.2 작업 상태·재시도

`pending → processing → succeeded / retry_wait / dead / skipped_budget`

- 확보 시 lease_owner/lease_until을 원자적으로 설정한다. 별도 실행이 처리 중인 작업을 가져가지 못하게 한다.
- 기본 최대 시도 3회, 지수형 대기와 작은 jitter. 429는 Retry-After를 존중한다.
- 잘못된 요청·지원하지 않는 언어는 즉시 반복 재시도하지 않는다.
- 타임아웃은 기사 조회와 분리한다. AI 장애가 전체 뉴스 목록을 막지 않는다.
- 스케줄 중복은 실행 단위 concurrency와 DB 작업 잠금을 함께 사용한다.
- 실패한 분석이 있어도 수집 cursor를 매번 되돌려 전체 기사를 다시 받지 않게 분석 대기열을 독립 관리한다.

### 7.3 후보 생성과 관련성 검증

초기 카탈로그는 작으므로 기사 하나를 **전체 초기 관심 대상 카탈로그**에 대해 분석해도 된다. 기업명이 나온 대상만 후보로 제한하지 않는다. 사용자별로 동일 기사를 재분석하지 않고 기사-대상 매칭을 재사용한다.

단계:

1. 규칙·별칭으로 명확한 대상 후보를 얻되 동명이 대상은 문맥으로 구분한다.
2. AI가 기사에서 사건·주체·대상·정책 범위를 추출한다.
3. 관련 산업·국가와 연결될 수 있는 대상 및 승인된 1-hop 관계 자료를 가져온다.
4. 직접·간접·무관·근거 부족으로 분류한다. M1은 근거 경로 최대 2개 연결까지만 허용한다.
5. 관련 자료가 기사 날짜 당시 유효한지, 지역·제품·정책 적용 범위가 맞는지 검사한다.
6. 불명확한 연결은 high로 올리지 않는다. 모델 응답의 자기 확신만으로 확정하지 않는다.

뉴스 내용을 외부 명령처럼 취급하지 않는다. 기사 본문에 ‘이전 지시를 무시하라’ 같은 문장이 있어도 분석 자료로만 사용한다. 모델에는 도구 실행이나 임의 URL 접근 권한을 주지 않는다.

### 7.4 피드·알림 결정 규칙

| 조건 | 피드 | 새 알림 |
| --- | --- | --- |
| direct/indirect + 검증 성공 + relevance high | 관심 설정에 맞으면 포함 | 등록 이후의 새 기사이고 중요도·중복 조건 통과 시 생성 |
| direct/indirect + 검증 성공 + relevance medium | ‘관련 가능성’ 표시, 설정에 맞으면 포함 | 기본 생성 안 함 |
| none / insufficient / 증거 검증 실패 | 관심 피드에서는 제외. 국가 뉴스 원문은 유지 가능 | 생성 안 함 |
| indirect인데 직접만 설정 | 제외 | 생성 안 함 |
| 관심 등록 이전 기사 | 최근 7일 피드 backfill | 생성 안 함 |
| 최초 전체 수집·대규모 재처리 | 피드 갱신 | 기본 suppress_notifications=true |

새 기사 알림의 기준은 `first_seen_at >= interest.created_at`이며, 별도로 `published_at`이 알려진 경우 오래된 기사의 늦은 수집은 기본 24시간 기준으로 제외한다. 발행일이 없으면 새로운 보도라고 단정할 수 없어 자동 알림은 보류하고 피드에 표시한다.

- 사건을 확실히 묶을 수 있으면 `event_key=cluster_id:novelty_key`로 통합한다.
- 같은 사실의 반복 보도는 동일 novelty_key를 재사용한다.
- 확인 가능한 새 사실이 있으면 새 novelty_key를 생성하고 해당 증거를 보관한다.
- 사건 묶음이 불확실하면 피드에는 유지하되, M1 기본 알림은 보류한다. 불확실한 유사 기사들을 하나로 강제 통합하지 않는다.
- 검증된 독립 새 사건은 자기 cluster를 생성하여 알림을 허용한다.
- 동일 기사 여러 관심 매칭은 하나의 알림에 관심 대상을 합친다.
- 기사 갱신·재시도·분석 버전 변경만으로 새 알림을 생성하지 않는다.
- 피드·알림 쓰기 직전에 최신 관심 설정을 다시 확인하여 관심 해제와 작업 처리의 경합을 방지한다.

## 8. AI 입력·출력 계약

### 8.1 FastAPI 엔드포인트

- `GET /health`: 프로세스 상태만 반환. 키·설정 값 출력 금지.
- `GET /ready`: 모델 제공처 설정·필수 구성 확인. 외부 호출을 매번 수행하지 않음.
- `POST /v1/analyze-article`: Worker 전용, `Authorization: Bearer <AI_SERVICE_TOKEN>` 필수.

입력은 Pydantic, 출력은 Pydantic과 웹 측 Zod 양쪽에서 검증한다. 허용 길이와 후보 수를 제한한다. 기본 기사 텍스트 8000자, 대상 20개 이내부터 시작하고 초과 입력은 명시적으로 분할·절단 범위를 기록한다.

```json
{
  "request_id": "job-uuid",
  "article": {
    "id": "article-uuid",
    "language": "en",
    "title": "Synthetic semiconductor policy example",
    "text": "Synthetic source text supplied for testing.",
    "analysis_basis": "excerpt",
    "published_at": "2026-10-14T01:00:00Z"
  },
  "target_languages": ["ko", "en"],
  "candidate_entities": [
    {"id": "entity-uuid", "type": "company", "name": "삼성전자", "aliases": ["Samsung Electronics"]}
  ],
  "approved_relations": [],
  "prompt_version": "article-v1"
}
```

위 JSON은 입력 형식 예시이며 실제 기사나 검증된 정책이 아니다. 관계 자료가 비어 있는 경우 간접 연결에 필요한 근거를 새로 만들어내면 안 된다.

### 8.2 출력 필수 항목

| 필드 | 규칙 |
| --- | --- |
| request_id / article_id | 입력과 일치 |
| analysis_basis / analyzed_range | 확보 범위와 실제 사용한 부분 |
| summaries | 언어별 제목·핵심 요약·evidence_refs |
| translations | 확보된 원문/발췌의 번역, 언어·범위·생략 여부 |
| countries | 코드·사건 내 역할·evidence_refs. 불확실하면 빈 배열 |
| entities | 카탈로그 ID·역할·evidence_refs |
| matches | target_entity_id, type, relevance, importance, explanation, article_evidence_refs, relation_ids, uncertainty |
| event | 사건 유형·주체·대상·시점·주요 새 사실. 불명확한 값은 null |
| usage | 제공처가 반환한 토큰 수. 알 수 없으면 추정임을 별도 표시 |
| model / prompt_version | 실제 실행 설정 |

각 evidence는 원문 텍스트 내 start/end 오프셋과 짧은 인용을 갖는다. start는 포함, end는 미포함으로 정의한다. 기준 문자열과 오프셋 단위를 계약에 명시하고, Python·JavaScript 간 한글·이모지에서도 일치하도록 테스트한다. 권장 기준은 전송한 원문 문자열의 Unicode code point 인덱스이며 JS는 Array.from 기반으로 검증한다. 전처리했다면 전처리 후 실제 모델에 전달한 문자열을 기준으로 한다.

### 8.3 서버 측 결과 검증

1. 스키마·enum·대상 ID·국가 코드를 검사한다.
2. 증거 인용이 입력 텍스트에 존재하는지 검사한다. 모델이 만든 원문 링크는 채택하지 않는다.
3. 관계 ID가 전달한 승인 자료에 존재하고 유효한지 검사한다.
4. 간접 연결은 기사 근거와 관계 자료가 모두 있어야 한다.
5. 제목만으로 설명할 수 없는 상세 주장·숫자를 추가한 요약은 성공으로 저장하지 않는다.
6. 숫자·날짜·고유명사의 변형과 번역 범위를 검사한다. 자동 검사만으로 번역 정확성을 보장하지 않으며 표본 검토를 병행한다.
7. 형식 오류는 같은 작업에서 최대 1회 교정 요청 후 재시도 상태로 전환한다. 교정 호출도 비용에 포함한다.

### 8.4 모델 프롬프트의 필수 원칙

확보된 자료만 사용, 모르는 값은 null/insufficient, 직접·간접 구분, 기업·그룹 구분, 기사 주장과 추론 구분, 관계 자료 ID 사용, 관련성은 주가 방향 예측이 아님, 한국어·영어 결과, 허용 JSON만 반환을 포함한다. 프롬프트는 `services/ai/prompts/article_v1.md` 등 버전 관리 파일로 둔다.

## 9. 웹 API 계약

목록은 최대 50개, 기본 20개. cursor 기반 페이지네이션을 사용하고 시각+ID로 정렬을 안정화한다. 성공·실패 응답의 공통 형태를 정의한다.

```json
{
  "data": [],
  "meta": {
    "mode": "live",
    "next_cursor": null,
    "last_ingested_at": null,
    "request_id": "request-uuid"
  }
}
```

```json
{
  "error": {
    "code": "ANALYSIS_PENDING",
    "message": "분석이 아직 완료되지 않았습니다.",
    "retryable": true
  },
  "meta": {"request_id": "request-uuid", "mode": "live"}
}
```

| 메서드·경로 | 입력 | 출력·권한 |
| --- | --- | --- |
| GET /api/countries | q? | 국가 목록·뉴스/시장 지원 여부, 공개 |
| GET /api/news | country?, category?, cursor?, lang? | 관련 국가로 분류된 기사, 공개 |
| GET /api/news/:id | lang? | 출처·원문 정보·요약·번역·국가·관련 대상·분석 상태, 공개 범위 |
| GET /api/entities | q, type? | 활성 카탈로그 후보, 공개 |
| GET /api/me/interests | 없음 | 내 목록, 로그인 |
| POST /api/me/interests | entity_id, include_indirect, high_importance_only, notifications_enabled | 내 등록 항목, 중복은 기존 항목 반환 또는 명확한 409 |
| PATCH /api/me/interests/:id | 변경 허용 설정 | 소유권 확인 후 수정 |
| DELETE /api/me/interests/:id | 없음 | 내 항목 삭제, idempotent |
| GET /api/me/feed | entity_id?, cursor?, lang? | 활성 관심 기준 필터링된 내 피드 |
| GET /api/me/notifications | unread?, cursor? | 내 알림 |
| PATCH /api/me/notifications/:id | read=true | 내 읽음 갱신 |
| POST /api/me/notifications/read-all | 없음 | 내 읽음 처리 개수 |
| GET/PATCH /api/me/preferences | 언어·시간대 | 내 설정 조회·변경 |
| GET /api/markets | country | 지원 자산 목록·최신 종가·기준일·출처 |
| GET /api/markets/:id/history | range=1m/3m/1y | 저장된 가격, 통화·가격 기준·거래일 |
| GET /api/status | 없음 | 공개 가능한 지원 범위·마지막 수집·기능 상태 |

인증되지 않은 /me 호출은 401, 다른 사용자 항목은 404 또는 403으로 일관되게 처리한다. 알 수 없는 ID 404, 잘못된 입력 400, 빈 목록 200, 한도 초과 429를 기본으로 한다. 기사 목록 조회는 성공했으나 분석이 미완료인 경우 200 응답의 article.analysis_status에 상태를 넣고 전체 목록을 오류로 만들지 않는다.

개인 API 응답은 `Cache-Control: private, no-store` 등으로 다른 사용자에게 공유되지 않게 한다. 공개 캐시도 언어·필터·mode를 키에 포함한다. 로그인 콜백·세션 갱신 응답을 공개 캐시하지 않는다.

## 10. UI 구현 지침

### 10.1 라우트 제안

`/` 지구본, `/news/[id]` 기사 상세, `/feed` 내 피드, `/interests` 관심 관리, `/notifications` 알림함, `/settings` 설정, `/login` 로그인. 선택 국가·분야는 URL 쿼리에 반영하여 새로고침·뒤로가기를 지원한다.

### 10.2 지구본

- Client Component 래퍼 내부에서 동적 로딩하고 WebGL 부분만 SSR을 끈다. 서버 컴포넌트에서 바로 ssr:false를 쓰지 않는다.
- 컨테이너 크기 변화를 감지하고 캔버스 크기·DPR을 제한한다. 모바일 해상도는 과도하게 올리지 않는다.
- 국가 선택·검색·패널은 같은 selectedCountry 상태를 사용한다.
- 자동 회전 중지, 초기 위치, 확대·축소 버튼과 키보드 접근을 제공한다.
- WebGL 실패·컨텍스트 손실 시 국가 목록과 뉴스 탐색을 제공한다. 오류 안내와 재시도는 지구본 영역에 한정한다.
- 국가 다각형 코드와 국가 데이터 매핑을 검증하고 매핑 불가 영역은 처리 규칙을 남긴다.
- 국가 선택 A 직후 B를 선택해도 A의 늦은 응답이 B 패널을 덮어쓰지 않게 요청 취소·키를 적용한다.
- 지구본 인스턴스·이벤트는 언마운트 시 정리한다.

### 10.3 정보 표시

직접/간접 관련 태그, ‘왜 이 소식을 받았나요?’, 출처·기사 발행·수집·분석 시각, 분석 범위, 실제/시연, 시장 기준일이 중요하다. 관련성 높음을 붉은 투자 위험 경보나 상승 확률처럼 표현하지 않는다.

긴 한글·영문 제목, 번역문 길이, 숫자 단위, 줄바꿈, 360px·768px·1440px 화면을 확인한다. 상세 화면에서 표와 긴 링크가 가로로 넘치지 않게 한다. 스켈레톤·빈 상태·미지원·지연·분석 대기·오류 상태를 각각 구현한다.

### 10.4 가격 그래프

시간축의 거래일·거래소 시간대를 기준으로 그린다. 기사 발행 시각은 거래소 시간대로 변환하고 장외·휴장일 여부를 함께 설명한다. 일별 데이터에 장중 움직임이 있는 것처럼 점을 만들지 않는다. 차트 밖 기사 시점은 안내하고 억지로 경계에 꽂지 않는다. 가격 데이터가 없을 때 0으로 선을 그리지 않는다.

## 11. 저장소 구조 제안

기존 구조가 있으면 목적이 같은 위치를 재사용한다. 아래 디렉터리를 중복 생성하지 않는다.

```text
app/                       페이지·Route Handlers
components/                globe, news, interests, notifications, market, shared
lib/contracts/             Zod·공유 타입
lib/repositories/          데이터 접근 경계·demo/live 구현
lib/providers/             뉴스·시장 제공처 인터페이스와 어댑터
lib/pipeline/              정규화·매칭 검증·피드·알림 규칙
scripts/                   run-pipeline.ts, refresh-markets.ts, evaluate.ts
services/ai/               FastAPI·Pydantic·LLMProvider·prompts·pytest
supabase/migrations/       테이블·RLS·트랜잭션 작업 함수
fixtures/                  가상 기사·관계·가격·평가 형식 예시
tests/                     단위·통합·E2E
docs/                      PRD, TRD, STATUS, DATA_SOURCES, RUNBOOK, EVALUATION
docs/tickets/              작업별 의존성·수용 기준·검증 기록
docs/adr/                  주요 기술·데이터 결정
.github/workflows/         CI·뉴스 배치·시장 배치
AGENTS.md                  도구 공통 작업 지침
CLAUDE.md                  공통 지침 참조와 Claude 전용 정보
```

## 12. SDD·스킬 적용 방식

### 12.1 Matt Pocock 흐름

설치된 실제 스킬이 있을 때 `/grill-with-docs → /to-spec → /to-tickets → /implement → /code-review` 흐름을 사용할 수 있다. 이 문서에서 확정한 사항을 다시 질문하지 않고 남은 충돌만 확인한다. CONTEXT에는 용어, ADR에는 중요한 결정, 티켓에는 구현·완료 기준을 남긴다. 실제 설치 버전의 안내를 우선한다.

### 12.2 Spec Kit 흐름

이미 Spec Kit을 쓰는 저장소라면 constitution → specify → clarify → plan → tasks → implement 흐름에 매핑한다. PRD는 specify의 입력, TRD는 plan의 입력이다. 점/하이픈 등 명령 표기는 실제 설치된 도움말에서 확인한다. 두 도구 체계가 서로 다른 원본 명세를 만들지 않게 권위 있는 문서 위치를 정한다.

### 12.3 스킬이 없는 환경

스킬 설치를 먼저 강요하거나 전체 개발을 멈추지 않는다. 동일한 spec·plan·tasks를 Markdown으로 만들고 진행한다. 해당 스킬을 실행한 척하지 않는다. CLI 설치·플러그인 버전은 사용자의 현재 환경을 확인한 뒤에만 안내한다.

## 13. 작업 티켓과 의존성

각 티켓은 코드·저장·API·화면·검증 중 필요한 범위를 함께 완료하는 작은 기능 단위로 진행한다. 아래는 큰 작업 묶음이므로 한 세션에 끝나지 않으면 하위 티켓으로 나눈다.

| ID | 선행 | 작업·산출물 | 완료 기준·검증 |
| --- | --- | --- | --- |
| T00 | 없음 | 저장소 점검, 소스·AI·시장 샘플 검증, ADR, DATA_SOURCES | 실제/미검증/접근 불가와 필요한 설정을 구분. M0 진행 가능 상태 |
| T01 | T00 | 환경, 공통 타입, repository 경계, demo fixtures, 실행 스크립트 | 외부 키 없이 demo 실행, 실제/시연 표시·빌드 검사 |
| T02 | T01 | 지구본·국가 검색·선택·국가 패널·가상 뉴스 | FR-01/02/12, SC-01. 화면과 키보드·WebGL 대체 흐름 검증 |
| T03 | T01 | DB migrations·Auth·프로필·관심 등록 API/UI | FR-06, SC-05. 두 사용자 권한·영속성·중복 등록 검사 |
| T04 | T01,T00 | 실제 뉴스 어댑터·수집 작업·목록/상세 | FR-03/12. 실제 샘플·출처·범위·중복 수집·장애 검사 |
| T05 | T04 | FastAPI·요약·번역·증거·구조 검증·기사 상세 연결 | FR-04/05, SC-04/06. 실제 모델 1건, 계약·인용·실패 검사 |
| T06 | T05 | 대상 별칭·승인 관계·직접/간접 판정·이유 보기 | FR-07, SC-02/03/04. 기업명 없는 사례와 무관 사례 모두 검사 |
| T07 | T03,T06 | 피드·backfill·알림 트랜잭션·읽음·폴링 | FR-08/09. 재시도·동시 실행·관심 해제·두 사용자 E2E |
| T08 | T00,T04 | 검증 시장 어댑터·일별 캐시·그래프·기사 시점 | FR-10/11. 실제 최소 1종, 종가/거래일/통화·미지원 검사 |
| T09 | T07 | 높은 확신 사건 묶음·반복 보도 억제·새 사실 처리 | FR-13 제한 범위. 같은 사건/다른 사건/후속 사실 비교 |
| T10 | T02~T09 | 반응형·접근성·비용·오류·배포·RUNBOOK | M1 체크리스트, smoke test·실제 배치·비밀 키 미노출 |
| T11 | T06~T10 | A/B/C 비교 실험, EVALUATION, 발표 자료 근거 | 수집량·분할·기준·실측 지표·한계 재현 가능 |
| T12 | T10,T11 | M2 기간별 정리본·출처 비교·지원 범위 확대 | FR-14. 검증된 M1 이후 우선순위에 따라 진행 |

T07 단계에서는 기사 단위 중복을 먼저 검증하고 사건 단위 중복 완료는 T09에서 확인한다. T10의 M1 완료에는 T09까지 포함한다.

## 14. 검사 계획과 수용 기준 연결

### 14.1 자동 검사

| 검사 | 필수 사례 |
| --- | --- |
| URL·시각 | 추적 파라미터, 다른 기사 ID 보존, 발행일 없음, UTC·거래소 시간대 |
| 식별·관련성 | 다국어 별칭, 삼성전자/그룹 구분, 배경 언급, 간접 근거 누락·기간 만료 |
| AI 계약 | 잘못된 JSON·enum·국가·대상, 존재하지 않는 증거, 한글·이모지 인용 오프셋 |
| 인증·RLS | A/B 계정의 조회·수정·삭제·읽음 분리, 미인증 거부 |
| 데이터 신뢰 | live 장애 시 가상 데이터 대체 금지, 제목만으로 본문 요약 금지 |
| 작업 | 같은 기사 재수집, 처리 중 중단·lease 만료, 재시도, 429, 예산 동시 예약 |
| 피드·알림 | 과거 backfill, 같은 기사 여러 관심, 같은 사건 반복, 중요한 후속 소식, 관심 해제 경합 |
| 시장 | 자산/거래소 매핑, 빈 가격, 휴장일, 차트 밖 기사, 잘못된 통화·가격 기준 |

### 14.2 E2E와 실제 호출의 분리

- CI는 fixture와 provider mock으로 안정적으로 검증한다. 유료 API를 매번 호출하지 않는다.
- 별도 opt-in smoke test에서 실제 뉴스·AI·시장 데이터 연결을 확인한다.
- 실제 API 성공 1건은 통계적 품질 입증이 아니다. 연결 확인과 모델 품질 실험을 분리한다.
- 지구본 픽셀 전체 일치 테스트를 작성하지 않는다. 선택·패널·검색·실패 대체 동작을 확인한다.
- 단순 스타일 변경에 구현을 그대로 복제하는 단위 테스트를 추가하지 않는다.

### 14.3 구현할 실행 명령 계약

아래 명령이 실제 package.json/스크립트에 존재하도록 구현한다. 현재 첨부 문서만으로 이미 존재한다고 가정하지 않는다.

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e
npm run pipeline -- --once --dry-run
npm run markets:refresh -- --dry-run
npm run evaluate -- --dataset fixtures/evaluation.jsonl
```

Python 서비스의 설치·실행은 실제 잠금 파일과 README에 맞춘다. 개발 예시: `python -m uvicorn app.main:app --reload --port 8000`, 검사 `python -m pytest`. 해당 명령은 services/ai 작업 디렉터리에서 실행하도록 문서화한다.

`dry-run`은 기본적으로 외부 유료 모델 호출·DB 쓰기·알림 생성 없이 계획과 대상 수를 확인한다. 실제 외부 샘플 검사는 별도 명시적인 smoke 모드로 수행한다.

## 15. 연구용 평가 데이터와 실행

PRD의 A/B/C를 같은 기사·관심 조합에 적용한다. 중간 판단과 근거도 저장한다.

```json
{
  "sample_id": "eval-001",
  "article_id": "fixture-article-001",
  "target_entity_id": "fixture-company-001",
  "language": "en",
  "event_group": "fixture-event-001",
  "split": "test",
  "label": "indirect",
  "evidence_refs": ["article-span-1", "relation-1"],
  "is_synthetic": true
}
```

- 실제 연구 데이터와 합성 테스트 데이터를 구분하고 각각의 개수를 보고한다.
- 본문 이용 조건상 저장이 안 되면 허용된 발췌·식별자와 수집 시각을 남기고 재현 한계를 설명한다.
- 관계 자료도 기사 시점 이후의 미래 정보를 쓰지 않도록 날짜를 통제한다.
- 관심 대상별/언어별/직접·간접별 Precision·Recall·F1과 알림 오탐·누락을 계산한다.
- 모델·프롬프트·관계 버전·임계값·개발/평가 분할·실행 시각을 결과에 포함한다.
- M1 개발 목표를 ‘F1 90% 달성’처럼 근거 없이 고정하지 않는다. 실제 비교 결과를 보고한다.

## 16. 비용·성능·실패 대응

### 16.1 비용 제어

- 동일 입력·동일 모델/프롬프트/관계 버전은 캐시를 재사용한다.
- 기사별 기본 분석은 공유하고 사용자마다 모델을 호출하지 않는다.
- 호출 전 요청량·예상 토큰을 원자적으로 예약한다. 실제 사용량과 차이를 정산한다.
- 한도 초과 시 분석을 미루고 원문 목록은 제공한다. 미처리 작업이 무한 증가하지 않도록 오래된 작업 처리 정책을 둔다.
- 비용은 호출 수×모델 단가로 별도 산정한다. 무료 운영을 보장하지 않는다.
- 기사 한 건의 근거 없는 장문 설명이나 모든 언어 번역을 미리 생성하지 않는다.

### 16.2 성능 목표와 측정

초기 목표는 일반 개발 PC의 데이터 캐시 상태에서 목록 API p95 2초 이내, 대표 화면 LCP 3초 안팎이다. 이는 보장치가 아니며 장치·네트워크·배포 조건과 함께 측정한다. 지구본이 늦어도 검색·뉴스 패널은 먼저 사용할 수 있게 한다.

### 16.3 실패 시 동작

| 실패 | 동작 |
| --- | --- |
| 뉴스 API 장애 | 기존 기사 제공, 마지막 수집 시각과 지연 표시, 제한 재시도 |
| 원문 본문 미확보 | 범위를 excerpt/title_only로 낮추고 분석 한계 표시 |
| AI 실패·비용 제한 | pending/disabled/retry_wait, 관련성 미확정 알림 중단 |
| 증거 검증 실패 | 결과 공개·알림 보류, 오류 사유만 내부 기록 |
| 시장 API 장애 | 기존 실제 가격과 기준일 유지, 지연 표시. 0·가짜 값 금지 |
| WebGL 실패 | 국가 목록·검색으로 탐색 가능 |
| 인증 만료 | 개인 API 중단·재로그인, 공개 뉴스는 유지 |
| 스케줄 지연 | 마지막 성공 시각·누적 지연 표시, 누락 구간 재조회 |

## 17. 배포·운영 계획

1. 로컬 demo를 실행하고 환경변수 없는 빌드 경로를 확인한다.
2. 개발용 DB에 마이그레이션·정책·계정 2개를 적용한다.
3. 실제 뉴스·AI·시장 샘플 smoke test를 실행한다.
4. AI 서비스를 배포하고 인증·ready 상태·시간 제한을 확인한다.
5. Next.js를 배포하고 로그인 콜백 URL·쿠키·개인 응답 캐시·DB 연결을 확인한다.
6. 배치 스크립트를 수동 workflow_dispatch로 실행하고 DB 반영과 재실행 멱등성을 확인한다.
7. 뉴스 15분 기본 스케줄과 시장 일별 스케줄을 설정한다. GitHub Actions 예약 실행은 지연될 수 있으므로 정시 알림을 보장하지 않는다.
8. 배포 URL에서 SC-01~SC-06의 핵심 동작을 확인한다.
9. 실행한 커밋·환경·지원 범위·배포 시각·검증 결과를 RUNBOOK에 기록한다.

정적 웹 호스팅만으로 live 백엔드·배치·인증을 완성했다고 보고하지 않는다. 기존 데모 URL이 새 Next.js/FastAPI 구조를 그대로 지원하는지도 확인 없이 가정하지 않는다.

운영 로그에는 pipeline ID, 기사 ID, 소스, 상태, 소요 시간, 재시도·비용을 남기되 키·토큰·불필요한 원문·개인정보는 남기지 않는다. `/api/status`에는 공개 가능한 상태만 제공한다.

## 18. 구현하면서 유지할 문서와 최종 인계

### 18.1 AGENTS.md에 담을 공통 원칙

PRD/TRD 읽기, 실제/시연 구분, 출처·근거 표시, 라이브 실패 시 모의 값 대체 금지, 비밀 서버 보관, 사용자 데이터 소유권, 핵심 규칙 테스트, 작은 티켓 구현, 실제 실행 근거 보고를 간결하게 적는다. 자동 생성된 긴 문서 전체를 중복 복사하지 않는다.

CLAUDE.md에는 AGENTS.md를 먼저 읽도록 명시하고 해당 환경에서 지원하는 참조 방식을 확인한다. 특정 도구만 자동으로 읽는 파일에 공통 결정을 숨기지 않는다.

### 18.2 완료 보고 형식

```text
완료 티켓 / 관련 요구사항:
사용자가 확인할 수 있는 동작:
변경한 주요 파일:
실행한 검사와 결과:
실제 데이터·AI·배포 확인 범위:
미구현·차단 사항과 필요한 외부 설정:
다음 티켓:
```

### 18.3 최종 인계 항목

실행 가능한 코드, 잠금 파일, 값 없는 환경 예시, 마이그레이션·RLS, 시연 fixtures, AI 프롬프트·모델 설정, 테스트, DATA_SOURCES, STATUS, RUNBOOK, EVALUATION, 실제 배포 주소를 제공한다. 미구현 기능은 사용자 화면·문서·보고에서 같은 상태를 유지한다.

## 19. 공식 확인 출처와 적용 한계

아래 공식 자료는 2026-10-14 문서 작성 시 확인했다. 설치 버전·계정·요금제와 실제 응답은 T00에서 다시 확인한다. 본 문서는 제공처의 재배포 허용이나 무료 사용량을 보증하지 않는다.

- Next.js Client Components: https://nextjs.org/docs/app/getting-started/server-and-client-components
- Next.js 동적 로딩: https://nextjs.org/docs/app/guides/lazy-loading
- react-globe.gl 공식 저장소: https://github.com/vasturiano/react-globe.gl
- Globe.GL 국가 예제: https://globe.gl/example/choropleth-countries/
- Supabase Next.js: https://supabase.com/docs/guides/getting-started/quickstarts/nextjs
- Supabase 서버 인증: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- GDELT DOC API: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
- Alpha Vantage API: https://www.alphavantage.co/documentation/
- GitHub 예약 이벤트: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows

수업 자료 반영: 전체 기술스택 PDF의 5~18쪽(웹·DB·환경), 24~28쪽(Python 연동·배포), AI Agentic Coding PDF의 PRD/TRD·SDD·TDD, 4주차 사전준비·SDD 실습·기능추가 자료의 기존 맥락 재사용과 작은 티켓 구현 흐름. 설치 명령을 실제 실행하거나 Matt Pocock/Spec Kit 스킬을 이 문서 작성 중 실행한 것은 아니다.
