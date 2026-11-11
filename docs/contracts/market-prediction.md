# 계약: 다음 거래일 방향 예측 (prompt_version `market-v1`)

결정은 [ADR 0004](../adr/0004-next-day-prediction.md). 코드는 `services/ai/app/predict.py`, 프롬프트는 `services/ai/prompts/market_v1.md`, 테스트는 `services/ai/tests/test_predict.py`.

## 실행
| 명령 | 언제 | 하는 일 |
| --- | --- | --- |
| `python -m app.predict predict --market KR` | 07:20 KST 월–금 | 코스피·코스닥의 당일 세션 예측 |
| `python -m app.predict predict --market US` | 21:30 KST 월–금 | SPY·QQQ의 당일(미국 날짜) 세션 예측 |
| `python -m app.predict score` | 위 두 실행마다 먼저 | 종가가 들어온 예측 채점 |

자동 실행: `.github/workflows/predictions.yml` (종가 갱신 → 채점 → 뉴스 수집 → 예측).

## 모델 입력
- 종목별 최근 20거래일 종가와 전일 대비 변동률 (예측 세션 날짜 **이전** 종가만)
- 상대 시장 최근 3거래일 종가 (한국 예측에는 간밤 미국, 미국 예측에는 한국)
- 예측 시각 이전 36시간 안에 수집된 기사 최대 40건: id, 수집 시각, 출처, 제목, 한국어 요약 제목(분석된 경우)
- 공개 정보만 보낸다. 사용자 데이터는 보내지 않는다.

## 모델 출력 (JSON schema로 강제)
```json
{"predictions": [{"instrument_id": "inst-kospi", "prob_up": 57.5, "rationale_ko": "...", "rationale_en": "...", "evidence_article_ids": ["<article uuid>"]}]}
```
검증(`parse_prediction_output`):
- 시장의 종목마다 정확히 1개(누락·추가·중복이면 전체 거부, 저장 안 함)
- `prob_up` 0–100. `direction` = 50 이상이면 `up`, 미만이면 `down`
- `evidence_article_ids`는 입력으로 준 기사 id만 남긴다(지어낸 id는 버림)

## 저장 (`public.predictions`, `supabase/migrations/20261111000000_predictions.sql`)
- `(instrument_id, target_date)` 유일. 같은 세션을 다시 예측해도 **처음 것을 유지**(insert ignore)
- `created_at`, `before_open`은 **DB 시계로** 기록(트리거). 클라이언트 값은 무시
- 저장 후 예측 칸(확률·방향·근거·입력 기록·모델 등)은 수정 불가(트리거, `PREDICTION_IMMUTABLE`). 채점 칸만 채울 수 있다
- 누구나 읽기 가능(RLS select), 쓰기는 service_role만

## 채점
- 기준 종가: 예측 세션 **직전 거래일** 종가. 실제: 예측 세션 종가
- `up`/`down` 일치하면 `hit=true`. 종가가 같으면 `flat`, `hit=null`(적중률 계산에서 제외)
- 예측 세션 종가가 없고 그 뒤 거래일 종가가 있으면 `no_session`(휴장). 아직 없으면 기다린다(가짜 값으로 채우지 않음)
- 적중률은 `before_open=true`이고 `score_status='scored'`인 예측만으로 계산한다
