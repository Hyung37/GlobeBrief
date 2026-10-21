"""Provider-neutral LLM interface used by the analyzer."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable


@dataclass(frozen=True)
class LLMResult:
    text: str  # raw model text (expected to be JSON)
    model: str  # model that actually served the request
    input_tokens: int | None = None  # None = provider did not report
    output_tokens: int | None = None
    stop_reason: str | None = None


class ProviderError(Exception):
    """A provider call failed. `retryable` tells the worker whether to retry later."""

    def __init__(self, code: str, retryable: bool, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code
        self.retryable = retryable


@runtime_checkable
class LLMProvider(Protocol):
    name: str
    model: str

    async def complete(self, *, system: str, user: str, json_schema: dict) -> LLMResult:
        """Single-turn completion constrained to `json_schema`. Raises ProviderError."""
        ...
