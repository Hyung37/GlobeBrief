"""Anthropic (Claude) provider using the official `anthropic` SDK and structured outputs."""

from __future__ import annotations

import anthropic

from .base import LLMResult, ProviderError

# Models that accept the server-side refusal fallback in its `"default"` form on the
# Claude API. Haiku has no server-side fallback, so it is intentionally absent.
_FALLBACK_DEFAULT_MODELS = frozenset({"claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1"})
_FALLBACK_BETA = "server-side-fallback-2026-07-01"

MAX_OUTPUT_TOKENS = 16000  # non-streaming; keeps requests under SDK HTTP timeouts


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, *, api_key: str, model: str, timeout_s: float = 120.0, max_retries: int = 2) -> None:
        self.model = model
        self._client = anthropic.AsyncAnthropic(api_key=api_key, timeout=timeout_s, max_retries=max_retries)

    async def complete(self, *, system: str, user: str, json_schema: dict) -> LLMResult:
        kwargs: dict = {
            "model": self.model,
            "max_tokens": MAX_OUTPUT_TOKENS,
            "system": system,
            "messages": [{"role": "user", "content": user}],
            "output_config": {"format": {"type": "json_schema", "schema": json_schema}},
        }
        try:
            if self.model in _FALLBACK_DEFAULT_MODELS:
                response = await self._client.beta.messages.create(
                    **kwargs, betas=[_FALLBACK_BETA], fallbacks="default"
                )
            else:
                response = await self._client.messages.create(**kwargs)
        except anthropic.AuthenticationError as exc:
            raise ProviderError("AI_PROVIDER_AUTH", retryable=False, message="provider rejected credentials") from exc
        except anthropic.PermissionDeniedError as exc:
            raise ProviderError("AI_PROVIDER_AUTH", retryable=False, message="provider denied permission") from exc
        except anthropic.BadRequestError as exc:
            raise ProviderError("AI_PROVIDER_BAD_REQUEST", retryable=False, message="provider rejected request") from exc
        except anthropic.RateLimitError as exc:
            raise ProviderError("AI_PROVIDER_RATE_LIMITED", retryable=True, message="provider rate limited") from exc
        except anthropic.APIStatusError as exc:
            retryable = exc.status_code >= 500 or exc.status_code in (408, 409)
            raise ProviderError("AI_PROVIDER_ERROR", retryable=retryable, message=f"provider status {exc.status_code}") from exc
        except anthropic.APIConnectionError as exc:  # includes timeouts
            raise ProviderError("AI_PROVIDER_UNAVAILABLE", retryable=True, message="provider unreachable") from exc

        if response.stop_reason == "refusal":
            raise ProviderError("AI_PROVIDER_REFUSED", retryable=False, message="provider declined the request")

        text = "".join(block.text for block in response.content if getattr(block, "type", None) == "text")
        usage = getattr(response, "usage", None)
        return LLMResult(
            text=text,
            model=getattr(response, "model", None) or self.model,
            input_tokens=getattr(usage, "input_tokens", None),
            output_tokens=getattr(usage, "output_tokens", None),
            stop_reason=response.stop_reason,
        )
