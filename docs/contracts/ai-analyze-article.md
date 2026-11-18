# AI 분석 계약: `POST /v1/analyze-article` (prompt_version `article-v2`)

TRD §8을 구체화한 계약. Python(Pydantic, `services/ai/app/schemas.py`)과 TS(Zod, `lib/contracts/ai.ts`)가 같은 형태를 검증한다.

## 공통 규칙

- 인증: `Authorization: Bearer <AI_SERVICE_TOKEN>`. 불일치 401. 토큰 미설정 서버는 503 `AI_NOT_CONFIGURED`.
- `AI_MODE=off`이면 503 `{"error":{"code":"AI_DISABLED","retryable":false}}`.
- 오프셋: **evidence가 가리키는 필드 문자열의 Unicode code point 인덱스**, start 포함·end 미포함. JS 검증은 `Array.from(str)` 기준.
- `article.text`는 최대 8000 code point. 초과 시 앞 8000자만 분석하고 `analyzed_range.truncated=true`.
- `candidate_entities` 최대 20개, `approved_relations` 최대 50개. 초과 입력은 422.

## Request

```jsonc
{
  "request_id": "string (1..100)",
  "article": {
    "id": "string",
    "language": "ko" | "en",
    "title": "string (1..500)",
    "text": "string | null",              // 확보한 본문/발췌. title_only면 null
    "analysis_basis": "full_text" | "excerpt" | "title_only",
    "published_at": "ISO-8601 | null"
  },
  "target_languages": ["ko", "en"],          // 1..2개
  "candidate_entities": [
    {"id": "string", "type": "country|company|industry|event|instrument",
     "name": "string", "aliases": ["string"], "country_code": "KR | null"}
  ],
  "approved_relations": [
    {"id": "string", "from_entity_id": "string", "to_entity_id": "string",
     "relation_type": "string",             // 예: member_of_industry, subject_to_policy, supplies_to
     "scope": {},                           // 지역·제품·정책 범위 (자유 JSON)
     "evidence_text": "string",
     "valid_from": "YYYY-MM-DD | null", "valid_to": "YYYY-MM-DD | null"}
  ],
  "prompt_version": "article-v2"
}
```

## Response 200

```jsonc
{
  "request_id": "...", "article_id": "...",
  "analysis_basis": "full_text|excerpt|title_only",
  "analyzed_range": {"field": "text|title", "start": 0, "end": 1234, "truncated": false},
  "evidence": [
    {"id": "e1", "field": "title|text", "start": 0, "end": 10, "quote": "정확히 field[start:end]"}
  ],
  "summaries": [
    {"language": "ko|en", "title": "string", "key_points": ["string"], "evidence_refs": ["e1"]}
  ],
  "translations": [
    {"language": "ko|en", "title": "string", "text": null,
     "scope": "title", "omitted": false}   // v2: 제목만 번역, text는 항상 null
  ],
  "countries": [{"code": "US", "role": "occurrence|participant|background", "evidence_refs": ["e1"]}],
  "entities":  [{"entity_id": "...", "role": "subject|object|participant|background", "evidence_refs": ["e1"]}],
  "matches": [
    {"target_entity_id": "...",
     "type": "direct|indirect|none|insufficient",
     "relevance": "high|medium|low",
     "importance": "high|normal",
     "explanation": {"ko": "string", "en": "string"},
     "article_evidence_refs": ["e1"],
     "relation_ids": ["rel-id"],
     "uncertainty": "string|null"}
  ],
  "event": {"type": "string|null", "actors": ["entity id or name"], "targets": ["..."],
            "occurred_at": "string|null", "new_facts": ["string"]} | null,
  "usage": {"input_tokens": 0, "output_tokens": 0, "estimated": false},
  "model": "string", "prompt_version": "article-v2",
  "validation": {"status": "passed|failed", "issues": [{"code": "string", "detail": "string"}]}
}
```

## 검증 규칙 (양쪽 공통, 실패 시 `validation.status=failed`)

1. enum·대상 ID(candidate에 존재)·국가 코드(ISO alpha-2 대문자) 검사.
2. 모든 evidence의 `quote == field[start:end]` (code point 기준). 참조된 evidence id 존재.
3. `relation_ids`는 approved_relations에 존재하고 `published_at` 날짜 기준 유효 기간 안.
4. `type=indirect`는 `article_evidence_refs` ≥1 **그리고** `relation_ids` ≥1. 아니면 실패.
5. `type=direct`는 `article_evidence_refs` ≥1.
6. `analysis_basis=title_only`이면 `type=indirect` 금지(→ insufficient 이어야 함), `translations[].scope`는 `title`, `text`는 null.
7. 요약 key_points에 원문(title+text)에 없는 숫자가 있으면 실패 (`NUMBER_NOT_IN_SOURCE`). 번역 title/text의 숫자 집합이 원문 숫자 집합의 부분집합이 아니면 실패.
8. none/insufficient 매치는 relevance `low` 이어야 함.

형식 오류(JSON 파싱/스키마)는 같은 작업에서 최대 1회 교정 재요청, 그래도 실패하면 502 `AI_OUTPUT_INVALID` (retryable=true).

**article-v2 (2026-11-18)**: 번역은 제목만 한다. 기사 본문 번역은 언론사 저작물의 2차적 저작물이라 만들지도 저장하지도 않는다 — 프롬프트(`prompts/article_v2.md`)·구조화 출력 스키마(`scope` enum = `title`)로 요청하고, AI 서비스가 응답 직전에 `text`를 null로 정리하며(`title_only_translations`), 파이프라인이 저장 전에 한 번 더 걸러내고(`withoutTranslatedText`), DB 제약이 거부한다(`20261118130000_drop_translated_text.sql`).
