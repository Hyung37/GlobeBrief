# ADR 0001 — AI 제공처: Anthropic Claude

상태: 채택 (실제 호출 검증 전) · 2026-10-14

## 결정
- 제공처: Anthropic, 공식 Python SDK `anthropic` (requirements.txt에 고정).
- 기본 모델: `claude-sonnet-5-5` (`AI_MODEL`로 교체). 구조화 출력(JSON schema)으로 응답 형태를 강제.
- 서비스 경계: `services/ai`의 `LLMProvider` 인터페이스. `AI_MODE=off`면 503 `AI_DISABLED`, Worker는 기사를 `disabled`로 두고 원문 목록은 계속 제공.

## 이유
구조화 출력 지원, 한국어·영어 품질, 팀 개발 도구와 같은 생태계. 인터페이스로 분리해 다른 제공처로 교체 가능.

## 확인 필요 (T00 잔여)
- 실제 키로 1건 호출, 스키마 수용 여부, 응답 지연·토큰 사용량.
- 요금: 호출 수 × 모델 단가로 별도 산정. 무료 운영을 가정하지 않는다.
- Claude Code 구독과 서비스 API 과금은 별개.
