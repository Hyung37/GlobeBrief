"""Google Gemini provider using the official `google-genai` SDK and JSON-schema output.

Chosen for its free tier (docs/adr/0001-ai-provider.md). Free-tier inputs and outputs may be
used by Google to improve its products, so only public article text and the public catalog
are ever sent here — never user data.
"""

from __future__ import annotations

from google import genai
from google.genai import errors, types

from .base import LLMResult, ProviderError

MAX_OUTPUT_TOKENS = 16000

# Finish reasons that mean the model declined or was stopped by a safety filter.
_REFUSAL_FINISH = frozenset({"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"})


class GeminiProvider:
    name = "gemini"

    def __init__(self, *, api_key: str, model: str, timeout_s: float = 120.0) -> None:
        self.model = model
        self._client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=int(timeout_s * 1000)))

    async def complete(self, *, system: str, user: str, json_schema: dict) -> LLMResult:
        config = types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            response_json_schema=json_schema,
            max_output_tokens=MAX_OUTPUT_TOKENS,
        )
        try:
            response = await self._client.aio.models.generate_content(model=self.model, contents=user, config=config)
        except errors.ClientError as exc:
            if exc.code == 429:
                raise ProviderError("AI_PROVIDER_RATE_LIMITED", retryable=True, message="provider rate limited") from exc
            if exc.code in (401, 403):
                raise ProviderError("AI_PROVIDER_AUTH", retryable=False, message="provider rejected credentials") from exc
            raise ProviderError("AI_PROVIDER_BAD_REQUEST", retryable=False, message=f"provider status {exc.code}") from exc
        except errors.APIError as exc:  # ServerError and anything else from the API
            raise ProviderError("AI_PROVIDER_ERROR", retryable=True, message=f"provider status {exc.code}") from exc
        except (TimeoutError, OSError) as exc:  # connection failures and timeouts
            raise ProviderError("AI_PROVIDER_UNAVAILABLE", retryable=True, message="provider unreachable") from exc

        feedback = response.prompt_feedback
        if feedback is not None and feedback.block_reason is not None:
            raise ProviderError("AI_PROVIDER_REFUSED", retryable=False, message="provider blocked the prompt")
        if not response.candidates:
            raise ProviderError("AI_PROVIDER_REFUSED", retryable=False, message="provider returned no candidate")
        candidate = response.candidates[0]
        finish = candidate.finish_reason.name if candidate.finish_reason is not None else None
        if finish in _REFUSAL_FINISH:
            raise ProviderError("AI_PROVIDER_REFUSED", retryable=False, message="provider declined the request")

        parts = candidate.content.parts if candidate.content and candidate.content.parts else []
        text = "".join(p.text for p in parts if p.text and not p.thought)
        usage = response.usage_metadata
        output_tokens = None
        if usage is not None and usage.candidates_token_count is not None:
            output_tokens = usage.candidates_token_count + (usage.thoughts_token_count or 0)
        return LLMResult(
            text=text,
            model=response.model_version or self.model,
            input_tokens=usage.prompt_token_count if usage is not None else None,
            output_tokens=output_tokens,
            stop_reason=finish.lower() if finish else None,
        )
