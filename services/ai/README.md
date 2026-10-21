# GlobeBrief AI service

FastAPI service that analyzes one article per request for the worker. The contract is
`docs/contracts/ai-analyze-article.md` (prompt version `article-v1`); TRD §8 has the background.

## Setup

```bash
cd services/ai
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
python -m uvicorn app.main:app --reload --port 8000
```

The service reads configuration from process environment variables only (it does not load a
`.env` file). See `.env.example` for the names:

| Variable | Required | Meaning |
| --- | --- | --- |
| `AI_MODE` | yes | `off` (analysis returns 503 `AI_DISABLED`) or `provider` |
| `AI_PROVIDER` | provider mode | `anthropic` (the only supported provider) |
| `AI_MODEL` | no | Model ID. Default `claude-sonnet-5-5` |
| `AI_API_KEY` | provider mode | Anthropic API key, issued in the Claude Console (platform.claude.com). Secret |
| `AI_SERVICE_TOKEN` | yes | Shared secret with the worker. Generate a long random string. Secret |
| `AI_DAILY_TOKEN_BUDGET` | no | Per-UTC-day token ceiling for this process. Default 100000 |

Keep keys out of Git, docs, chat and screenshots.

## Endpoints

- `GET /health` – `{"status":"ok"}`. No configuration is returned.
- `GET /ready` – configuration check without external calls. Booleans only; 503 if provider mode is misconfigured.
- `POST /v1/analyze-article` – requires `Authorization: Bearer <AI_SERVICE_TOKEN>`.

Error body: `{"error": {"code": "...", "retryable": bool}}`.

| Status | Code | When |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | missing/wrong bearer token (checked before the body is read) |
| 503 | `AI_NOT_CONFIGURED` | `AI_SERVICE_TOKEN` unset, or provider mode missing key/provider |
| 503 | `AI_DISABLED` | `AI_MODE=off` |
| 422 | `INVALID_REQUEST` | request schema/limit violation; `issues` lists locations (input values are not echoed) |
| 429 | `AI_BUDGET_EXCEEDED` | daily token budget used up (retryable) |
| 502 | `AI_OUTPUT_INVALID` | model output still not schema-valid JSON after one repair request (retryable) |
| 502 | `AI_PROVIDER_*` | provider errors (`_RATE_LIMITED`, `_UNAVAILABLE`, `_ERROR` retryable; `_AUTH`, `_BAD_REQUEST`, `_REFUSED` not) |

A 200 response can still carry `validation.status = "failed"`; the worker must not publish or
notify on failed results.

## How analysis works

1. `article.text` is cut to its first 8000 code points (`analyzed_range.truncated`).
2. The system prompt is `prompts/article_v1.md`. Article data goes in the user message as JSON
   inside an `<article_data_NONCE>` block with a random per-request nonce, so article text cannot
   close the block, and the prompt tells the model the block is data, not instructions.
3. The Anthropic provider uses structured outputs (`output_config.format` JSON schema) and, for
   models that support it, the server-side refusal fallback (`fallbacks: "default"`).
4. If the output does not parse or match the schema, one repair request is sent; a second failure
   returns 502 `AI_OUTPUT_INVALID`. Both calls count toward `usage`.
5. Evidence offsets: the model copies quotes verbatim and estimates offsets; the service
   re-locates each quote in its field (nearest occurrence) and writes exact code point offsets.
   Quotes that do not occur in the field are left as-is and fail validation.
6. `app/validate.py` applies contract rules 1–8 and sets `validation`.

## Test

```bash
python -m pytest
```

Tests use a scripted fake provider (`tests/fakes.py`, test-only, not selectable by env) and
never call the real API.
