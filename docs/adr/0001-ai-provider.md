# ADR 0001 — AI 제공처: Google Gemini 무료 등급 (2026-11-11 개정, 처음: Anthropic Claude)

상태: 채택 (실제 호출 검증 전) · 2026-10-14 · **개정 2026-11-11**

## 결정 (2026-11-11)
- **제공처: Google Gemini API 무료 등급**, 공식 Python SDK `google-genai` (requirements.txt에 고정). `AI_PROVIDER=gemini`.
- **기본 모델: `gemini-3.5-flash-lite`** (`AI_MODEL`로 교체). JSON schema 출력(`response_json_schema`)으로 응답 형태를 강제.
- **Anthropic 연결은 남긴다.** `AI_PROVIDER=anthropic`으로 되돌릴 수 있다(학교·팀 크레딧이 생기면). 이때 모델은 `claude-haiku-5-5`를 쓴다(ADR 0005).
- 서비스 경계: `services/ai`의 `LLMProvider` 인터페이스. `AI_MODE=off`면 503 `AI_DISABLED`, Worker는 기사를 `disabled`로 두고 원문 목록은 계속 제공.

## 이유
- **비용 0원이 팀 결정.** Claude API는 무료 등급이 없어 선불 크레딧(최소 약 5달러)이 필요하고, 학교 Team 요금제 크레딧은 관리자 연결이 필요해 기한(11/6)까지 해결되지 않았다.
- Gemini 무료 등급은 Google 공식 가격표에 Flash·Flash-Lite 모델이 "Free of charge"로 나와 있고, 카드 없이 키를 받는다. 한국어 품질과 JSON 출력 지원.
- 인터페이스가 분리돼 있어 제공처 추가가 작은 변경으로 끝난다(`app/providers/gemini_provider.py`).

## 조건·한계
- **무료 등급은 보낸 내용과 응답이 Google 제품 개선에 쓰일 수 있고 사람이 볼 수도 있다.** 그래서 공개 기사 텍스트와 공개 카탈로그(엔티티·승인된 관계)만 보낸다. 사용자 이메일·관심 목록 등 개인 데이터는 보내지 않는다.
- 무료 등급은 분당·하루 호출 한도가 있다(Flash-Lite 하루 수백~1,500회로 알려짐, 출처마다 다름). 실제 한도는 AI Studio에서 확인하고, 기존 상한(`AI_MAX_ARTICLES_PER_DAY` 등)을 그 아래로 둔다.
- 한도 초과(429)는 재시도 가능한 오류로 처리한다. 가짜 결과로 채우지 않는다.

## 확인 필요
- 실제 키로 1건 호출: 분석 스키마(`MODEL_OUTPUT_JSON_SCHEMA`)를 Gemini가 받아들이는지, 응답 지연·토큰 사용량.
- 실제 하루 한도와 우리 사용량(기사 + 하루 2회 예측)이 맞는지.
- Claude Code 구독과 서비스 API 과금은 별개(변경 없음).
