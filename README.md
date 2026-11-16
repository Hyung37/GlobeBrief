# GlobeBrief

조작 가능한 3D 지구본에서 세계 뉴스와 증시를 탐색하고, AI가 언어·국가의 경계를 넘어 사용자의 관심 대상(국가·기업·산업·사건)과 연결된 소식을 **근거와 함께** 알려주는 웹앱.

- 기획서(PRD): [기획자료/GlobeBrief_기획서_PRD.md](기획자료/GlobeBrief_기획서_PRD.md) · 구현 계획(TRD): [기획자료/GlobeBrief_구현계획서_TRD.md](기획자료/GlobeBrief_구현계획서_TRD.md)
- 진행 상태: [docs/STATUS.md](docs/STATUS.md) — **현재 M0(시연) 완료, M1은 외부 설정 대기**
- 일정(MVP 발표 11/18 · 최종 발표 12/9): [docs/MVP_일정.md](docs/MVP_일정.md)

## 현재 실제 지원 범위

| 항목 | 상태 |
| --- | --- |
| 지구본·국가 검색·국가 패널 | 전 세계 174개국 선택 가능 (Natural Earth 110m, 3개 미매핑 영역은 선택 불가) |
| 뉴스 분석 국가 | KR, US, JP (사건·관련 국가 기준. 언론사 국가 기준 아님) |
| 기사·표시 언어 | 한국어, 영어 (일본어 미지원) |
| demo 모드 | 가상 기사 18건·가상 관계·가상 가격. 화면 전체에 "시연 데이터" 표시 |
| live 뉴스 | GDELT DOC 어댑터 구현. **실제 수집 미검증** (요청 제한에 걸림, `docs/DATA_SOURCES.md`) |
| live AI | FastAPI + Anthropic 제공처 구현. **실제 모델 호출 미검증** (API 키 없음) |
| live 계정·DB | Supabase 마이그레이션·RLS·API 구현. **실제 프로젝트에 적용 미검증** |
| live 시장 | Alpha Vantage 일별 종가 어댑터(SPY). **실제 응답 미검증**, 시드에서 `supported=false` |
| 알림 | 웹앱 내 알림만 (푸시·이메일 없음) |

## 빠른 시작 (demo, 키 불필요)

```bash
npm ci
npm run dev            # http://localhost:3000
```

`.env.local`이 없으면 `DATA_MODE=demo`로 동작한다. demo에서는 로그인이 없고 관심 목록·알림이 브라우저(localStorage)에만 저장된다. **알림함 → "시연: 새 기사 1건 수집"** 버튼으로 새 기사 유입을 흉내 내며, 실제 피드·알림 규칙(새 사실만 알림, 반복 보도 억제, 여러 관심 대상 통합)이 그대로 적용된다.

추천 시연 순서: 헤더 검색에서 `삼성전자` → 관심 등록 → 알림에서 "예시: 새 기사 1건 수집" → 지구본에서 대한민국 선택(카드 하단에 "삼성전자와 연결된 소식이 있어요" 배너, 기사 행에 *간접 관련* 칩) → "연결 이유 보기". 관심 피드에서는 기업명 없는 미국 수출통제 기사가 간접 관련으로 보이고 삼성그룹 기사는 제외된다. 두 번째 수집(반복 해설 기사)은 알림이 생기지 않는다.

## 검사

```bash
npm run lint && npm run typecheck && npm run test     # 단위 74개
npm run build
npm run test:e2e                                      # Playwright 22개, demo 빌드 대상 (데스크톱·360px)
npm run pipeline -- --once --dry-run --provider fixture
npm run evaluate -- --dataset fixtures/evaluation.jsonl
cd services/ai && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt && .venv/Scripts/python -m pytest
```

## live 모드 설정

환경변수 목록·의미는 [.env.example](.env.example), [services/ai/.env.example](services/ai/.env.example). 키는 문서·Git에 쓰지 않는다.

| 변수 | 발급처 | 사용 프로세스 | 필수 모드 |
| --- | --- | --- | --- |
| `DATA_MODE`, `NEXT_PUBLIC_DATA_MODE` | — (둘이 다르면 시작 실패) | 웹·Worker | 모두 |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase 프로젝트 설정 → API | 웹 | live |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API (secret) | Worker + 회원가입 API(서버 전용, 브라우저로 안 보냄) | live |
| `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` | AI 서비스 배포 주소 / 임의 생성 비밀 | Worker (+AI) | live + AI |
| `AI_MODE`, `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY` | Anthropic Console | AI 서비스 | live + AI |
| `ALPHA_VANTAGE_API_KEY` | Alpha Vantage (미국 지수 ETF·종목, 원/달러) | Worker·서버 API | 시장 |
| `KRX_API_KEY` | KRX Open API (코스피·코스닥, 한국 종목. API별 이용 신청) | Worker·서버 API | 시장 |

절차는 [docs/RUNBOOK.md](docs/RUNBOOK.md).

## 구조

```
app/                 페이지(/, /news/[id], /feed, /interests, /notifications, /settings, /login)·Route Handlers(/api/*)
components/          globe, news, market, personal, shared
lib/contracts/       Zod·공유 타입 (AI 계약, API DTO)
lib/repositories/    demo / supabase 구현 (PublicRepository, PersonalRepository)
lib/pipeline/        URL 정규화, AI 결과 검증, 피드·알림 규칙, 사건 묶음, 재시도
lib/providers/       GDELT 뉴스, Alpha Vantage 시장 어댑터
lib/client/          브라우저 API·demo 개인 저장소
scripts/             run-pipeline, refresh-markets, evaluate, build-countries, build-seed
services/ai/         FastAPI·Pydantic·LLMProvider·prompts·pytest
supabase/            migrations(테이블·RLS·작업 함수), seed.sql
fixtures/            가상 기사·관계·가격·평가 데이터
tests/               unit(Vitest), e2e(Playwright)
docs/                STATUS, DATA_SOURCES, RUNBOOK, EVALUATION, adr, tickets, contracts
기획자료/            PRD·TRD·간단기획서·팀플기획서·발표자료(pptx)·발표 대본
```

## 데이터 출처·라이선스

- 국가 경계: [world-atlas](https://github.com/topojson/world-atlas) (ISC) / Natural Earth (public domain), 국경은 1:5천만(50m)을 지구본용으로 다듬은 `public/data/countries-globe.json`(`scripts/build-globe-borders.ts`로 생성)에 로컬 포함. 선택 가능한 나라 목록은 110m 기준.
- 국가 한국어 이름: ICU(`Intl.DisplayNames`)로 생성.
- 지구 텍스처: 지구 사진은 NASA Blue Marble Next Generation 원본(공개 자료, 8k·4k·2k WebP). 지형·바다 마스크는 three-globe 예제 자산(MIT 패키지, NASA 공개 자료), 별 배경, 구름(turban/webgl-earth 유래, 공개 배포 전 조건 확인 필요). `scripts/build-textures.py`로 `public/textures`에 생성.
- 국기: [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT), `public/flags`. 글꼴: Pretendard (OFL-1.1).
- demo의 모든 기사·관계·가격은 가상이다. 실제 기업명은 식별용으로만 사용했다.
