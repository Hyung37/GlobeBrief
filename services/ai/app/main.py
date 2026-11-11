"""GlobeBrief AI service (FastAPI).

GET  /health               process liveness only
GET  /ready                configuration check, no external calls, booleans only
POST /v1/analyze-article   worker-only, Bearer AI_SERVICE_TOKEN
"""

from __future__ import annotations

import hmac
import json
import threading
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from .analyzer import AnalysisError, analyze_article
from .config import Settings, get_settings
from .providers.base import LLMProvider
from .schemas import AnalyzeRequest, AnalyzeResponse

ProviderFactory = Callable[[Settings], LLMProvider]


def _error(status: int, code: str, retryable: bool, **extra: Any) -> JSONResponse:
    body: dict[str, Any] = {"code": code, "retryable": retryable, **extra}
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else None
    return JSONResponse(status_code=status, content={"error": body}, headers=headers)


def default_provider_factory(settings: Settings) -> LLMProvider:
    """Production provider selection. Only real providers are selectable here."""
    if settings.provider == "anthropic" and settings.api_key:
        from .providers.anthropic_provider import AnthropicProvider

        return AnthropicProvider(api_key=settings.api_key, model=settings.model)
    if settings.provider == "gemini" and settings.api_key:
        from .providers.gemini_provider import GeminiProvider

        return GeminiProvider(api_key=settings.api_key, model=settings.model)
    raise RuntimeError("provider not configured")


class DailyTokenBudget:
    """In-process daily (UTC) token counter. The worker keeps the authoritative reservation;
    this is a second guard so a runaway caller cannot exceed AI_DAILY_TOKEN_BUDGET here."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._day = ""
        self._used = 0

    def _roll(self) -> None:
        today = datetime.now(timezone.utc).date().isoformat()
        if today != self._day:
            self._day, self._used = today, 0

    def exhausted(self, limit: int) -> bool:
        with self._lock:
            self._roll()
            return self._used >= limit

    def add(self, tokens: int) -> None:
        with self._lock:
            self._roll()
            self._used += tokens


def _authorized(header: str | None, expected: str) -> bool:
    if not header:
        return False
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer":
        return False
    return hmac.compare_digest(token.strip().encode("utf-8"), expected.encode("utf-8"))


def _clean_errors(exc: ValidationError) -> list[dict[str, Any]]:
    # Drop `input`/`ctx` so article text and other payload values are never echoed back.
    return [{"loc": list(e["loc"]), "type": e["type"], "msg": e["msg"]} for e in exc.errors()]


def create_app(provider_factory: ProviderFactory | None = None) -> FastAPI:
    app = FastAPI(title="GlobeBrief AI service", version="0.1.0")
    factory = provider_factory or default_provider_factory
    budget = DailyTokenBudget()
    providers: dict[tuple, LLMProvider] = {}

    def get_provider(settings: Settings) -> LLMProvider:
        key = (settings.provider, settings.model, settings.api_key)
        if key not in providers:
            providers.clear()
            providers[key] = factory(settings)
        return providers[key]

    app.state.token_budget = budget

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/ready")
    async def ready() -> JSONResponse:
        settings = get_settings()
        checks = settings.readiness_checks()
        ok = all(checks.values())
        return JSONResponse(
            status_code=200 if ok else 503,
            content={
                "status": "ready" if ok else "not_ready",
                "mode": settings.mode if settings.mode in ("off", "provider") else "invalid",
                "analysis_enabled": ok and settings.analysis_enabled,
                "checks": checks,
            },
        )

    @app.post(
        "/v1/analyze-article",
        response_model=AnalyzeResponse,
        openapi_extra={
            "requestBody": {"required": True, "content": {"application/json": {"schema": AnalyzeRequest.model_json_schema()}}}
        },
    )
    async def analyze(request: Request) -> Any:
        settings = get_settings()

        # 1. Authentication (before reading the body).
        if not settings.service_token:
            return _error(503, "AI_NOT_CONFIGURED", False)
        if not _authorized(request.headers.get("authorization"), settings.service_token):
            return _error(401, "UNAUTHORIZED", False)

        # 2. Mode.
        if settings.mode == "off":
            return _error(503, "AI_DISABLED", False)
        if not all(settings.readiness_checks().values()):
            return _error(503, "AI_NOT_CONFIGURED", False)

        # 3. Input validation.
        try:
            payload = json.loads(await request.body())
        except (json.JSONDecodeError, UnicodeDecodeError):
            return _error(422, "INVALID_REQUEST", False, issues=[{"loc": ["body"], "type": "json_invalid", "msg": "body is not valid JSON"}])
        try:
            body = AnalyzeRequest.model_validate(payload)
        except ValidationError as exc:
            return _error(422, "INVALID_REQUEST", False, issues=_clean_errors(exc))

        # 4. Cost guard.
        assert settings.daily_token_budget is not None  # guaranteed by readiness_checks
        if budget.exhausted(settings.daily_token_budget):
            return _error(429, "AI_BUDGET_EXCEEDED", True)

        # 5. Analyze.
        try:
            provider = get_provider(settings)
        except RuntimeError:
            return _error(503, "AI_NOT_CONFIGURED", False)
        try:
            result = await analyze_article(body, provider)
        except AnalysisError as exc:
            if exc.usage is not None:
                budget.add(exc.usage.input_tokens + exc.usage.output_tokens)
            return _error(exc.status_code, exc.code, exc.retryable)
        budget.add(result.usage.input_tokens + result.usage.output_tokens)
        return JSONResponse(status_code=200, content=result.model_dump(mode="json"))

    return app


app = create_app()
