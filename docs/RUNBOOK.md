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
   - `ADMIN_USER_IDS=계정ID1,계정ID2` — 관리자 계정의 고유 ID(쉼표로 여러 개). 내 컴퓨터에서 `npm run admin:user-id -- <아이디>`로 찾는다(.env.local의 service role 키 사용). 아이디로 정하지 않는 이유: 사용자가 자기 로그인 이메일을 바꿔 관리자 아이디를 흉내 낼 수 있다. 바꾸면 서버를 다시 시작/배포
   - 가입 남용 제한(코드에 고정): 같은 IP 15분 5번, 전체 1시간 30건, 승인 대기 200개. 넘으면 "가입 신청이 너무 많습니다" — 승인 대기가 200개면 관리자 화면에서 정리한다
   - `NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS=school.ac.kr` — 비어 있으면 가입 신청을 받지 않는다
2. **기존 계정**: 회원제 시작(2026-11-19 00:00 KST) 전에 만든 계정은 승인 표시가 없어도 승인된 회원으로 본다 — 테스터는 바로 로그인.
3. **승인·거절·탈퇴 처리**: 관리자 아이디로 로그인 → 오른쪽 위 계정 메뉴 → "관리자 · 회원 관리"(`/admin`). 이름·학번을 수강생 명단과 대조해 승인. 거절·탈퇴 처리는 계정과 개인 기록을 즉시 삭제(되돌릴 수 없음). 관리자는 자기 자신·다른 관리자를 지울 수 없다.
4. **(나중에, Supabase 담당자) 추가 잠금**: SQL Editor에서 `20261118120000_hide_article_text.sql` → `20261118130000_drop_translated_text.sql` → `20261118140000_member_approval.sql` 순서로 실행. 웹은 이것 없이도 비회원을 막지만(서버 API), 이 SQL은 공개 키로 DB에 직접 요청하는 것까지 막는다. 언제 실행해도 웹은 그대로 동작한다.
5. **(나중에, Supabase 담당자) Auth 설정**: Authentication → Sign In / Providers → "Allow new users to sign up" 끄기, "Allow anonymous sign-ins" 꺼짐 확인 → Save changes. Email 공급자는 끄지 않는다. 회원제 시작 뒤 Supabase에 직접 만든 계정은 승인 대기로 보므로 급하지 않다.

### 로그인 잠금·비밀번호 재설정 (2026-11-26)
- 비밀번호를 **3번 틀리면 계정이 잠긴다**(기록은 로그인 계정 app_metadata `login_failures`·`locked_at`, 모든 서버 공통). 잠긴 계정은 맞는 비밀번호로도 로그인되지 않고 "관리자(수업 담당자)에게 연락해 재설정 요청" 안내가 뜬다. 로그인에 성공하면 틀린 기록은 지워진다.
- 로그인 실패 문구(2026-11-29): 없는 아이디는 "존재하지 않는 아이디", 있는 아이디는 "비밀번호가 틀렸습니다(남은 기회 N번)". 그래서 아이디가 있는지는 알 수 있다(결정된 정책).
- **푸는 방법**: 아래 "아이디·비밀번호 찾기"대로 관리자가 `/admin` 회원 목록의 "비밀번호 재설정"을 쓴다 — 임시 비밀번호(8~64자, 영문+숫자, 아이디 포함 금지) → "바꾸고 잠금 풀기". 아이디와 임시 비밀번호는 **본인 확인 후 본인에게만** 직접 알려 준다. 회원이 로그인하면 "지금 바꿔 주세요" 배너가 뜨고, 설정 → 비밀번호 변경에서 바꾸면 사라진다. 재설정하면 그 회원의 기존 로그인(다른 기기 포함)은 모두 끊긴다.

### 아이디·비밀번호 찾기 (2026-12-01 변경: 관리자 직접 연락)
- 예전 방식(요청 양식 → DB 표 `account_requests` → 관리자 화면 요청 목록)은 없앴다. 마이그레이션 `20261129020000_account_requests.sql`도 저장소에서 지웠다 — **실행하지 않는다**. 이미 실행했다면 표가 남아 있어도 쓰지 않으므로 해가 없다(지우려면 `drop table public.account_requests;`).
- 사용자: 로그인 화면 → "아이디·비밀번호 찾기"(`/account-help`) → 안내만 나온다: 관리자 이메일(**globebrief026@gmail.com**, `lib/legal/policy.ts`의 `ADMIN_EMAIL`)로 이름·학번·가입한 학교 이메일과 아이디 찾기/비밀번호 재설정을 보낸다. 이메일은 글자로만 보여 주고 메일 쓰기 링크는 없다. 계정 잠김 안내·잠김 오류 문구에도 같은 주소가 나온다.
- 관리자:
  1. `/admin` 회원 목록 위 **검색칸**(이름·학번·학교 이메일·아이디)으로 그 회원을 찾는다
  2. 이름·학번·학교 이메일이 가입 정보와 같은지 확인한다 — 다르면 처리하지 않는다. 보낸 주소가 가입한 학교 이메일이 아니면 특히 조심한다(메일은 아무 주소에서나 보낼 수 있다)
  3. "비밀번호 재설정" → 임시 비밀번호 → "바꾸고 잠금 풀기" (잠금도 풀리고 그 회원의 기존 로그인은 모두 끊긴다)
  4. 아이디와 임시 비밀번호를 **본인에게만** 직접 알려 준다. 회원이 로그인하면 "지금 바꿔 주세요" 배너가 뜬다
- 주의: 아이디만 알면 누구나 3번 틀려 남의 계정을 잠글 수 있다(결정된 정책). 잠김 문의가 잦으면 알려 줄 것.
- 관리자 자신의 비밀번호는 설정 화면에서 바꾼다(관리자 화면에서 자기 계정·**다른 관리자 계정**은 재설정 불가 — 2026-11-27).
- **관리자 계정은 잠기지 않는다**(2026-12-03): `ADMIN_USER_IDS`에 있는 계정은 비밀번호를 몇 번 틀려도 잠기지 않고 틀린 횟수도 세지 않으며, 아이디별 시도 제한(10분 10번)도 받지 않는다. 예전에 남은 잠금 기록이 있어도 맞는 비밀번호면 로그인되고 기록이 지워진다. **IP별 제한(같은 IP 10분 20번)은 그대로** 받는다 — 마구 보내면 Supabase가 우리 서버 IP 전체를 막아 모든 회원이 로그인하지 못하게 되기 때문. 그래서 관리자 비밀번호가 마지막 방어선이다: **12자 이상 무작위 비밀번호**를 쓴다. 관리자 계정의 틀린 로그인은 서버 로그(Vercel → Logs)에 `[login] admin wrong password`와 IP로 남는다.
- 관리자 계정이 IP 제한에 걸렸을 때: 약 10분 기다리거나 다른 네트워크(휴대폰 데이터 등)에서 로그인한다. 관리자 비밀번호를 잊었으면 Supabase 대시보드 → Authentication → Users → 그 계정에서 비밀번호를 재설정한다.
- 참고: 잠금은 우리 로그인 API에서만 센다. Supabase 비밀번호 로그인 주소를 직접 부르는 시도는 세지 않는다(근본 해결은 Supabase Auth 비밀번호 확인 훅 — 요금제 확인 필요).

### 로그인 유지 기간 (2026-11-27)
- Supabase 기본은 사실상 무기한 로그인(쿠키 약 400일, 갱신 토큰 만료 없음 — 시간 제한은 유료 요금제 기능)이라, 서버(`proxy.ts`)가 서명된 쿠키 `gb_session`의 마지막 사용 시각으로 직접 끊는다.
- 기본: 브라우저를 닫거나 **12시간** 안 쓰면 로그아웃. 로그인 화면 "로그인 상태 유지": **30일**. 관리자 계정: 유지를 골라도 **8시간**, 브라우저를 닫으면 로그아웃.
- 서명 비밀값은 `SUPABASE_SERVICE_ROLE_KEY`에서 만든다(따로 환경 변수 없음). 서비스 키를 바꾸면 모든 회원이 한 번 다시 로그인한다.
- 이 규칙을 배포하면 **이미 로그인해 있던 회원은 한 번 로그아웃**된다(사용 표시가 없으므로) — 정상.
- 시간을 바꾸려면 `lib/auth/session-mark.ts`의 `IDLE_LIMIT_SEC`(테스트 `tests/unit/session-mark.test.ts`도 함께) — 개인정보 처리방침 8조 문구도 같이 고친다.

## 5-2. 분쟁·폭력 레이어 (UCDP)

둘러보기의 "분쟁·폭력" 레이어(회원 전용, 2026-11-27 변경). **나라 색** = UCDP Country-Year Dataset on Organized Violence(`organizedviolencecy`)의 그 해 사망자(국가 분쟁 `sb` + 무장 단체끼리 `ns` + 민간인 대상 `os`, best) 합계 단계 — 25~99 · 100~999 · 1,000~9,999 · 10,000 이상(구간은 GlobeBrief가 정함, 25명 미만은 칠하지 않음). **점** = UCDP GED 후보판의 최근 90일 사건, 세 종류 모두, 종류별 색(국가 분쟁 흰색 · 무장 단체끼리 보라 · 민간인 대상 하늘색), 크기 = 사망자. 위치가 나라 단위(`where_prec` 6 이상)인 사건은 점으로 그리지 않고 상태 칸에 따로 알린다. UCDP 쪽 번호는 0부터. 코드 `lib/layers/conflicts.ts`(해석)·`conflicts-service.ts`(호출, 12시간 공유 캐시)·`components/brief/conflictStyle.ts`(색).

1. **토큰**: UCDP API 관리자에게 이메일로 신청(용도 설명, 답변 3~5 영업일, https://ucdp.uu.se/apidocs/). 받은 값을 `.env.local`·배포 환경의 `UCDP_ACCESS_TOKEN`에만 넣는다(서버 전용, 채팅·문서·GitHub 금지). 없으면 레이어에 "토큰이 설정되지 않았습니다"가 뜬다.
2. **판 번호 갱신**: 판 번호를 꼭 붙여 부르는 API라 새 판이 나와도 저절로 바뀌지 않는다. apidocs 화면에서 최신 판을 확인해
   - 연간(매년 여름 무렵): `UCDP_ACD_VERSION` (예: 26.1 → 27.1) — 나라별 연간 폭력 자료의 판. 자료 연도는 판 번호에서 계산(26.1 → 2025).
   - 후보판(매달): `UCDP_CANDIDATE_VERSIONS`에 최근 90일을 덮는 판을 쉼표로 (예: 분기판 `26.01.26.09` + 월간판 `26.0.10`). 화면에 받은 자료의 마지막 날짜가 표시된다.
   - 바꾼 뒤 서버를 다시 시작/배포 (캐시 12시간).
3. **호출 수**: 12시간마다 연간 1번 + 후보판 쪽 수만큼(쪽당 1,000건). 하루 한도 5,000번(오류 포함)에 한참 못 미친다.
4. **출처**: 자료 출처 화면(`/credits`)에 CC BY 4.0과 인용 문헌을 적었다. 레이어 화면에는 자료 판·연도·기간을 늘 함께 보여 준다.

## 5-3. Vercel 배포에서 알아 둘 것 (2026-11-26)

- **서버 캐시**: Vercel은 서버를 여러 개 띄우고 자주 새로 켠다. 외부 자료(지진·위성·비행기·분쟁·미국 시세)는 Next 데이터 캐시(`unstable_cache`, `lib/layers/cache.ts`의 `shared`)로 모든 서버가 나눠 쓴다. 이 캐시는 **새 배포에도 남는다** — 응답 모양을 바꾸면 캐시 이름의 판(`:v1`)을 올린다.
- **미국 시세 파일**: 프로젝트 폴더에 쓸 수 없어 `/tmp/globebrief`에 쓴다(서버마다 따로, 재시작하면 사라짐). 쓰기에 실패해도 받은 시세는 보여 준다. 그날 거래일까지 다 들어온 시세만 공유 캐시에 넣는다. Alpha Vantage 호출 수 표시는 서버마다 따로 세어 틀리므로 Vercel에서는 숨긴다.
- **비밀 파일**: 서버 코드는 `.env.local`을 읽지 않는다(값은 배포 환경 변수로). 빌드 후 `.next/server/app/api/**/route.js.nft.json`에 `.env.local`이 없어야 한다.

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
