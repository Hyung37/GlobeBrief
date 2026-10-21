"""TEST-ONLY provider. Not importable from app/ and not selectable through any env var."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.providers.base import LLMResult, ProviderError


@dataclass
class FakeCall:
    system: str
    user: str
    json_schema: dict


@dataclass
class FakeProvider:
    """Returns scripted responses in order. A ProviderError item is raised instead."""

    responses: list[str | ProviderError]
    model: str = "fake-model"
    name: str = "fake"
    input_tokens: int | None = 100
    output_tokens: int | None = 50
    calls: list[FakeCall] = field(default_factory=list)

    async def complete(self, *, system: str, user: str, json_schema: dict) -> LLMResult:
        self.calls.append(FakeCall(system=system, user=user, json_schema=json_schema))
        if not self.responses:
            raise AssertionError("FakeProvider ran out of scripted responses")
        item = self.responses.pop(0)
        if isinstance(item, ProviderError):
            raise item
        return LLMResult(
            text=item,
            model=self.model,
            input_tokens=self.input_tokens,
            output_tokens=self.output_tokens,
            stop_reason="end_turn",
        )
