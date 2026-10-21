# RUNBOOK

TRD §17 순서. **아직 실제 배포를 하지 않았다** — 아래는 실행 절차이며, 수행 후 맨 아래 기록표를 채운다.

## 1. 로컬 demo
```bash
npm ci && npm run build && npm start      # 환경변수 없이 demo
```

## 2. Supabase
1. 프로젝트 생성 → SQL Editor에서 `supabase/migrations/20261014000000_init.sql` 실행 → `supabase/seed.sql` 실행 (또는 Supabase CLI `supabase db push`).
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
Secrets: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`, `MARKET_API_KEY`.
1. `News pipeline` → workflow_dispatch, `suppress_notifications=true` (최초 backfill은 알림 없이).
2. 같은 작업 재실행 → `articles`, `notifications` 행 수가 늘지 않는지(멱등성) 확인.
3. 이후 15분 schedule에 맡긴다 (GitHub 예약은 지연될 수 있음 — 정시 보장 아님).
4. `Market refresh` 수동 실행 → `market_bars` 확인 → `instruments.supported=true`.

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
