"""GeminiProvider call shape and response mapping, with the SDK client stubbed (no network)."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest
from google.genai import errors, types

from app.providers.base import ProviderError
from app.providers.gemini_provider import GeminiProvider
from app.schemas import MODEL_OUTPUT_JSON_SCHEMA


class _Models:
    def __init__(self, result):
        self.result = result
        self.kwargs = None

    async def generate_content(self, **kwargs):
        self.kwargs = kwargs
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def _provider(result, model: str = "gemini-3.5-flash-lite") -> tuple[GeminiProvider, _Models]:
    p = GeminiProvider(api_key="dummy", model=model)
    models = _Models(result)
    p._client = SimpleNamespace(aio=SimpleNamespace(models=models))
    return p, models


def _response(parts=None, finish="STOP", block_reason=None, candidates=True):
    parts = parts if parts is not None else [types.Part(text='{"a": 1}')]
    cand = [types.Candidate(content=types.Content(role="model", parts=parts), finish_reason=types.FinishReason(finish))] if candidates else []
    return types.GenerateContentResponse(
        candidates=cand,
        model_version="gemini-3.5-flash-lite-001",
        prompt_feedback=types.GenerateContentResponsePromptFeedback(block_reason=types.BlockedReason(block_reason)) if block_reason else None,
        usage_metadata=types.GenerateContentResponseUsageMetadata(prompt_token_count=1200, candidates_token_count=300, thoughts_token_count=50),
    )


def test_structured_json_request_and_mapping():
    p, models = _provider(_response())
    result = asyncio.run(p.complete(system="sys", user="usr", json_schema=MODEL_OUTPUT_JSON_SCHEMA))
    k = models.kwargs
    assert k["model"] == "gemini-3.5-flash-lite"
    assert k["contents"] == "usr"
    cfg = k["config"]
    assert cfg.system_instruction == "sys"
    assert cfg.response_mime_type == "application/json"
    assert cfg.response_json_schema == MODEL_OUTPUT_JSON_SCHEMA
    assert cfg.temperature is None  # provider defaults, like the Anthropic path
    assert result.text == '{"a": 1}'
    assert result.model == "gemini-3.5-flash-lite-001"
    # Thinking tokens count toward output so the daily budget sees everything the call used.
    assert (result.input_tokens, result.output_tokens) == (1200, 350)
    assert result.stop_reason == "stop"


def test_thought_parts_are_not_returned_as_text():
    p, _ = _provider(_response(parts=[types.Part(text="reasoning...", thought=True), types.Part(text='{"b": 2}')]))
    assert asyncio.run(p.complete(system="s", user="u", json_schema={})).text == '{"b": 2}'


def test_max_tokens_is_reported_not_hidden():
    p, _ = _provider(_response(finish="MAX_TOKENS"))
    assert asyncio.run(p.complete(system="s", user="u", json_schema={})).stop_reason == "max_tokens"


@pytest.mark.parametrize("finish", ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"])
def test_safety_finish_is_a_refusal(finish):
    p, _ = _provider(_response(finish=finish))
    with pytest.raises(ProviderError) as e:
        asyncio.run(p.complete(system="s", user="u", json_schema={}))
    assert (e.value.code, e.value.retryable) == ("AI_PROVIDER_REFUSED", False)


def test_blocked_prompt_is_a_refusal():
    p, _ = _provider(_response(block_reason="SAFETY", candidates=False))
    with pytest.raises(ProviderError) as e:
        asyncio.run(p.complete(system="s", user="u", json_schema={}))
    assert e.value.code == "AI_PROVIDER_REFUSED"


@pytest.mark.parametrize(
    ("exc", "code", "retryable"),
    [
        (errors.ClientError(429, {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED"}}), "AI_PROVIDER_RATE_LIMITED", True),
        (errors.ClientError(401, {"error": {"code": 401, "message": "bad key", "status": "UNAUTHENTICATED"}}), "AI_PROVIDER_AUTH", False),
        (errors.ClientError(403, {"error": {"code": 403, "message": "denied", "status": "PERMISSION_DENIED"}}), "AI_PROVIDER_AUTH", False),
        (errors.ClientError(400, {"error": {"code": 400, "message": "schema", "status": "INVALID_ARGUMENT"}}), "AI_PROVIDER_BAD_REQUEST", False),
        (errors.ServerError(503, {"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}}), "AI_PROVIDER_ERROR", True),
        (TimeoutError("timed out"), "AI_PROVIDER_UNAVAILABLE", True),
    ],
)
def test_errors_map_to_provider_errors(exc, code, retryable):
    p, _ = _provider(exc)
    with pytest.raises(ProviderError) as e:
        asyncio.run(p.complete(system="s", user="u", json_schema={}))
    assert (e.value.code, e.value.retryable) == (code, retryable)
    assert "dummy" not in str(e.value)  # never leak the key
