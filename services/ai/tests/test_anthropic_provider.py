"""AnthropicProvider call shape and response mapping, with the SDK client stubbed (no network)."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest

from app.providers.anthropic_provider import AnthropicProvider
from app.providers.base import ProviderError
from app.schemas import MODEL_OUTPUT_JSON_SCHEMA


class _Messages:
    def __init__(self, response):
        self.response = response
        self.kwargs = None

    async def create(self, **kwargs):
        self.kwargs = kwargs
        return self.response


def _provider(model: str, response) -> tuple[AnthropicProvider, _Messages, _Messages]:
    p = AnthropicProvider(api_key="dummy", model=model)
    beta, plain = _Messages(response), _Messages(response)
    p._client = SimpleNamespace(beta=SimpleNamespace(messages=beta), messages=plain)
    return p, beta, plain


def _response(stop_reason="end_turn"):
    return SimpleNamespace(
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text='{"a": 1}')],
        model="claude-sonnet-5-5",
        stop_reason=stop_reason,
        usage=SimpleNamespace(input_tokens=1200, output_tokens=300),
    )


def test_structured_output_and_fallback_on_sonnet_5_5():
    p, beta, plain = _provider("claude-sonnet-5-5", _response())
    result = asyncio.run(p.complete(system="sys", user="usr", json_schema=MODEL_OUTPUT_JSON_SCHEMA))
    assert plain.kwargs is None
    k = beta.kwargs
    assert k["model"] == "claude-sonnet-5-5"
    assert k["output_config"] == {"format": {"type": "json_schema", "schema": MODEL_OUTPUT_JSON_SCHEMA}}
    assert k["fallbacks"] == "default" and k["betas"] == ["server-side-fallback-2026-07-01"]
    assert k["messages"] == [{"role": "user", "content": "usr"}] and k["system"] == "sys"
    assert "thinking" not in k and "temperature" not in k
    assert result.text == '{"a": 1}'
    assert (result.input_tokens, result.output_tokens) == (1200, 300)


def test_haiku_uses_plain_endpoint_without_fallback():
    p, beta, plain = _provider("claude-haiku-5-5", _response())
    asyncio.run(p.complete(system="s", user="u", json_schema={}))
    assert beta.kwargs is None and "fallbacks" not in plain.kwargs


def test_refusal_raises_non_retryable():
    p, _, _ = _provider("claude-sonnet-5-5", _response(stop_reason="refusal"))
    with pytest.raises(ProviderError) as info:
        asyncio.run(p.complete(system="s", user="u", json_schema={}))
    assert info.value.code == "AI_PROVIDER_REFUSED" and info.value.retryable is False
