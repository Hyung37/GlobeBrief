# RUNBOOK

TRD §17 순서. **아직 실제 배포를 하지 않았다** — 아래는 실행 절차이며, 수행 후 맨 아래 기록표를 채운다.

## 1. 로컬 demo
```bash
npm ci && npm run build && npm start      # 환경변수 없이 demo
```

## 2. Supabase
1. 프로젝트 생성 → `supabase/migrations/`의 파일을 **이름 순서대로 모두** 실행(init → article_image → explicit_grants) → `supabase/seed.sql` 실행. SQL Editor에 붙여넣거나, 세션 풀러 주소(Connect → Session pooler)로 직접 접속해 실행한다. `explicit_grants`가 빠지면 새 프로젝트에서는 앱이 표를 읽지 못하고, 예전 프로젝트에서는 anon에 불필요한 권한이 남는다.
2. Auth → Email 활성화, Site URL·Redirect URL에 `https://<web>/auth/callback` 추가.
3. 테스트 계정 A·B 생성 → A는 삼성전자, B는 미국 등록 → B 세션으로 A의 interest id에 PATCH/DELETE 시 404/무변경인지 확인 (SC-05).

## 3. AI 서비스 (Render 등)
```bash
cd services/ai
pip install -r requirements.txt
AI_MODE=provider AI_PROVIDER=anthropic AI_API_KEY=... AI_SERVICE_TOKEN=... \
  python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT
```
확인: `GET /health` 200, `GET /ready`의 `analysis_enabled: true`, 토큰 없는 POST 401.

## 4. 웹 (Vercel)
환경변수: `DATA_MODE=live`, `NEXT_PUBLIC_DATA_MODE=live`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. **service role 키는 웹에 넣지 않는다.**
확인: `/api/status`의 mode=live, `/api/me/interests` 비로그인 401, 응답 헤더 `Cache-Control: private, no-store`.

## 5. 배치 (GitHub Actions)
Secrets: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALPHA_VANTAGE_API_KEY`, `KRX_API_KEY`, `AI_API_KEY` (Gemini). AI 서비스는 작업 안에서 띄우고 토큰도 실행마다 새로 만들므로 `AI_SERVICE_URL`·`AI_SERVICE_TOKEN` Secret은 필요 없다(배포 전까지).
0. `Predictions` → workflow_dispatch(KR/US)로 한 번 돌려 `predictions` 행이 생기는지 확인. 예약: 07:20·21:30 KST 월–금.
0-1. **정시 실행(Supabase pg_cron).** GitHub 예약은 이 저장소에서 4–8시간 늦어(11/12–13) 예측이 장 시작 후에 저장됐다. `supabase/migrations/20261114000000_scheduler.sql`을 SQL Editor에서 실행하면 pg_cron이 07:20·21:30 KST 정각에 GitHub API로 `Predictions`를 시작한다(워크플로 자체 예약은 늦은 예비로 남김). 그다음 저장소 주인 계정의 Fine-grained 토큰(GlobeBrief만, Actions: Read and write)을 Vault에 넣는다 — Dashboard → Integrations → Vault → Add new secret, 이름 `github_dispatch_token` (또는 `select vault.create_secret('<토큰>', 'github_dispatch_token');`). 토큰은 저장소·채팅에 쓰지 않는다. 확인: `select private.dispatch_workflow('markets.yml');` → 1분 안에 `Market refresh` 실행이 생기면 성공.
1. `News pipeline` → workflow_dispatch, `suppress_notifications=true` (최초 backfill은 알림 없이).
2. 같은 작업 재실행 → `articles`, `notifications` 행 수가 늘지 않는지(멱등성) 확인.
3. 이후 15분 schedule에 맡긴다 (GitHub 예약은 지연될 수 있음 — 정시 보장 아님).
4. `Market refresh` 수동 실행 → `market_bars` 확인 (4종목: KOSPI·KOSDAQ는 KRX, SPY·QQQ는 Alpha Vantage. 첫 실행은 KRX 약 150일치 백필). 예약: 08:20 KST 월–금.

## 5-1. 회원 승인 (2026-11-18 회원제)

가입 신청 → 관리자 승인 → 로그인. 비회원은 첫 화면의 둘러보기(지구본·위성·지진·나라 이름)만 쓴다. 규칙 `lib/auth/member.ts`.
**Supabase SQL 없이 동작한다**: 승인 상태·학교 이메일·이름·학번은 Supabase Auth 계정의 `app_metadata`(사용자가 못 고침, 서버가 service role 키로만 바꿈)에 있고, 관리자는 서버 환경 변수로 정한다.

1. **서버 환경 변수** (`.env.local`·배포 환경, 서버 전용 값은 브라우저에 나가지 않음)
   - `SUPABASE_SERVICE_ROLE_KEY` — 가입·승인·목록에 필요 (이미 있음)
   - `ADMIN_USERNAMES=아이디1,아이디2` — 관리자 아이디(쉼표로 여러 개). 바꾸면 서버를 다시 시작/배포
   - `NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS=school.ac.kr` — 비어 있으면 가입 신청을 받지 않는다
2. **기존 계정**: 회원제 시작(2026-11-19 00:00 KST) 전에 만든 계정은 승인 표시가 없어도 승인된 회원으로 본다 — 테스터는 바로 로그인.
3. **승인·거절·탈퇴 처리**: 관리자 아이디로 로그인 → 오른쪽 위 계정 메뉴 → "관리자 · 가입 승인"(`/admin`). 이름·학번을 수강생 명단과 대조해 승인. 거절·탈퇴 처리는 계정과 개인 기록을 즉시 삭제(되돌릴 수 없음). 관리자는 자기 자신·다른 관리자를 지울 수 없다.
4. **(나중에, Supabase 담당자) 추가 잠금**: SQL Editor에서 `20261118120000_hide_article_text.sql` → `20261118130000_drop_translated_text.sql` → `20261118140000_member_approval.sql` 순서로 실행. 웹은 이것 없이도 비회원을 막지만(서버 API), 이 SQL은 공개 키로 DB에 직접 요청하는 것까지 막는다. 언제 실행해도 웹은 그대로 동작한다.
5. **(나중에, Supabase 담당자) Auth 설정**: Authentication → Sign In / Providers → "Allow new users to sign up" 끄기, "Allow anonymous sign-ins" 꺼짐 확인 → Save changes. Email 공급자는 끄지 않는다. 회원제 시작 뒤 Supabase에 직접 만든 계정은 승인 대기로 보므로 급하지 않다.

## 5-2. 분쟁 지역 레이어 (UCDP)

둘러보기의 "분쟁 지역 (전쟁)" 레이어(회원 전용). 기준은 UCDP를 그대로 따른다: UCDP/PRIO Armed Conflict Dataset의 `intensity_level` 2(한 해 전투 사망 1,000명 이상)인 분쟁의 `gwno_loc` 나라를 칠하고, UCDP GED 후보판에서 그 분쟁의 국가 관련 전투(type 1) 최근 90일을 점으로 찍는다. 코드 `lib/layers/conflicts.ts`(해석)·`conflicts-service.ts`(호출, 12시간 캐시).

1. **토큰**: UCDP API 관리자에게 이메일로 신청(용도 설명, 답변 3~5 영업일, https://ucdp.uu.se/apidocs/). 받은 값을 `.env.local`·배포 환경의 `UCDP_ACCESS_TOKEN`에만 넣는다(서버 전용, 채팅·문서·GitHub 금지). 없으면 레이어에 "토큰이 설정되지 않았습니다"가 뜬다.
2. **판 번호 갱신**: 판 번호를 꼭 붙여 부르는 API라 새 판이 나와도 저절로 바뀌지 않는다. apidocs 화면에서 최신 판을 확인해
   - 연간(매년 봄 무렵): `UCDP_ACD_VERSION` (예: 26.1 → 27.1). 자료 연도는 판 번호에서 계산(26.1 → 2025).
   - 후보판(매달): `UCDP_CANDIDATE_VERSIONS`에 최근 90일을 덮는 판을 쉼표로 (예: 분기판 `26.01.26.09` + 월간판 `26.0.10`). 화면에 받은 자료의 마지막 날짜가 표시된다.
   - 바꾼 뒤 서버를 다시 시작/배포 (캐시 12시간).
3. **호출 수**: 12시간마다 연간 1번 + 후보판 쪽 수만큼(쪽당 1,000건). 하루 한도 5,000번(오류 포함)에 한참 못 미친다.
4. **출처**: 자료 출처 화면(`/credits`)에 CC BY 4.0과 인용 문헌을 적었다. 레이어 화면에는 자료 판·연도·기간을 늘 함께 보여 준다.

## 6. 장애 대응
| 증상 | 확인 | 조치 |
| --- | --- | --- |
| 새 기사 없음 | `pipeline_runs.counts_json.errors` | GDELT 제한이면 다음 실행 대기. 쿼리 구문 오류면 `gdelt.ts` 수정 |
| 분석 대기 누적 | `processing_jobs` status별 개수, `usage_daily` | 예산 초과면 `skipped_budget`. 한도 조정 또는 다음 날 |
| 분석 실패 | `analysis_runs.validation_issues` | 반복 코드(예: NUMBER_NOT_IN_SOURCE) 확인 후 프롬프트 새 버전 |
| 알림 중복 의심 | `notifications` UNIQUE(user_id,event_key/article_id) | 제약이 있으면 중복 불가. event_key 분포 확인 |

## 배포 기록
| 일시 | 커밋 | 대상 | 결과 | 확인자 |
| --- | --- | --- | --- | --- |
| (미배포) | | | | |
