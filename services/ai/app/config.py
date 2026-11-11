"""Environment-driven settings. Read fresh on every call so tests can patch os.environ.

Never log or return the values of AI_API_KEY / AI_SERVICE_TOKEN.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

DEFAULT_MODELS = {"anthropic": "claude-sonnet-5-5", "gemini": "gemini-3.5-flash-lite"}
DEFAULT_DAILY_TOKEN_BUDGET = 100_000
SUPPORTED_PROVIDERS = frozenset(DEFAULT_MODELS)


@dataclass(frozen=True)
class Settings:
    mode: str  # "off" | "provider" | anything else = misconfigured
    provider: str
    model: str
    api_key: str | None
    service_token: str | None
    daily_token_budget: int | None  # None = invalid value configured

    @property
    def analysis_enabled(self) -> bool:
        return self.mode == "provider"

    def readiness_checks(self) -> dict[str, bool]:
        """Booleans only; never values."""
        checks = {
            "service_token": bool(self.service_token),
            "mode": self.mode in ("off", "provider"),
            "daily_token_budget": self.daily_token_budget is not None,
        }
        if self.mode == "provider":
            checks["provider"] = self.provider in SUPPORTED_PROVIDERS
            checks["model"] = bool(self.model)
            checks["api_key"] = bool(self.api_key)
        return checks


def _clean(name: str) -> str | None:
    value = os.environ.get(name)
    if value is None:
        return None
    value = value.strip()
    return value or None


def _budget() -> int | None:
    raw = _clean("AI_DAILY_TOKEN_BUDGET")
    if raw is None:
        return DEFAULT_DAILY_TOKEN_BUDGET
    try:
        value = int(raw)
    except ValueError:
        return None
    return value if value > 0 else None


def get_settings() -> Settings:
    provider = (_clean("AI_PROVIDER") or "anthropic").lower()
    return Settings(
        mode=(_clean("AI_MODE") or "off").lower(),
        provider=provider,
        model=_clean("AI_MODEL") or DEFAULT_MODELS.get(provider, ""),
        api_key=_clean("AI_API_KEY"),
        service_token=_clean("AI_SERVICE_TOKEN"),
        daily_token_budget=_budget(),
    )
