"""Next-session direction predictions and scoring (docs/adr/0004-next-day-prediction.md).

    python -m app.predict predict --market KR   # before 09:00 KST
    python -m app.predict predict --market US   # before 09:30 ET
    python -m app.predict score                 # after closes are stored (scripts/refresh-markets.ts)

A forecast is stored once per (instrument, session) and never replaced; the database also
refuses edits to forecast columns and decides `before_open` with its own clock. Only public
inputs (prices, article titles/summaries) are sent to the model.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Protocol
from zoneinfo import ZoneInfo

from .providers.base import LLMProvider, ProviderError

PROMPT_VERSION = "market-v1"
NEWS_WINDOW = timedelta(hours=36)
NEWS_LIMIT = 40
PRICE_DAYS = 20

MARKETS = {
    "KR": {"tz": ZoneInfo("Asia/Seoul"), "open": time(9, 0), "context": "US"},
    "US": {"tz": ZoneInfo("America/New_York"), "open": time(9, 30), "context": "KR"},
}

PREDICTION_JSON_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "predictions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "instrument_id": {"type": "string"},
                    "prob_up": {"type": "number"},
                    "rationale_ko": {"type": "string"},
                    "rationale_en": {"type": "string"},
                    "evidence_article_ids": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["instrument_id", "prob_up", "rationale_ko", "rationale_en", "evidence_article_ids"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["predictions"],
    "additionalProperties": False,
}


@dataclass(frozen=True)
class Session:
    target_date: date | None  # None = weekend, no session
    open_utc: datetime | None
    before_open: bool


@dataclass(frozen=True)
class Prediction:
    instrument_id: str
    prob_up: float
    direction: str
    rationale_ko: str
    rationale_en: str
    evidence_article_ids: list[str]


def market_session(market: str, now: datetime) -> Session:
    """The session a run at `now` forecasts: the market's local calendar day. Holidays are not
    known here; such forecasts are marked `no_session` at scoring time."""
    m = MARKETS[market]
    local = now.astimezone(m["tz"])
    if local.weekday() >= 5:
        return Session(None, None, False)
    open_utc = datetime.combine(local.date(), m["open"], tzinfo=m["tz"]).astimezone(timezone.utc)
    return Session(local.date(), open_utc, now < open_utc)


@lru_cache(maxsize=1)
def _system_prompt() -> str:
    return (Path(__file__).resolve().parent.parent / "prompts" / "market_v1.md").read_text(encoding="utf-8")


def _closes(rows: list[dict]) -> str:
    out, prev = [], None
    for r in rows:
        c = float(r["close"])
        chg = f" ({(c / prev - 1) * 100:+.2f}%)" if prev else ""
        out.append(f"  {r['trading_date']}: {c:,.2f}{chg}")
        prev = c
    return "\n".join(out) or "  (no data)"


def build_prompt(
    market: str,
    target: date,
    instruments: list[dict],
    bars: dict[str, list[dict]],
    context: dict[str, list[dict]],
    articles: list[dict],
) -> tuple[str, str]:
    lines = [f"Market: {market}. Target session: {target.isoformat()} (local date).", "", "Instruments to forecast:"]
    for inst in instruments:
        lines += [f"- instrument_id: {inst['id']} ({inst.get('symbol', '')}, {inst.get('name_ko', '')})", "  Recent daily closes:", _closes(bars.get(inst["id"], []))]
    lines += ["", "Overseas market context (latest closes):"]
    for iid, rows in context.items():
        lines += [f"- {iid}", _closes(rows)]
    if not context:
        lines.append("  (none)")
    lines += ["", f"News collected before this forecast ({len(articles)} items, newest first):"]
    for a in articles:
        summary = f" | 요약: {a['summary_ko']}" if a.get("summary_ko") else ""
        lines.append(f"- id: {a['id']} | {a.get('first_seen_at', '')} | {a.get('source', '')} | {a['title']}{summary}")
    if not articles:
        lines.append("  (none — forecast from prices only)")
    return _system_prompt(), "\n".join(lines)


def parse_prediction_output(raw: str, instrument_ids: list[str], article_ids: list[str]) -> list[Prediction]:
    """Strict: exactly one prediction per instrument, probability in [0, 100]. Evidence ids the
    model invented are dropped (only ids we supplied may be cited)."""
    try:
        data = json.loads(raw)
        items = data["predictions"]
    except (ValueError, KeyError, TypeError) as exc:
        raise ValueError("PREDICTION_BAD_JSON") from exc
    by_id: dict[str, dict] = {}
    for it in items:
        iid = it.get("instrument_id")
        if iid in by_id:
            raise ValueError("PREDICTION_DUPLICATE_INSTRUMENT")
        by_id[iid] = it
    if set(by_id) != set(instrument_ids):
        raise ValueError("PREDICTION_INSTRUMENT_SET")
    allowed = set(article_ids)
    out = []
    for iid in instrument_ids:
        it = by_id[iid]
        p = float(it["prob_up"])
        if not 0 <= p <= 100:
            raise ValueError("PREDICTION_PROB_RANGE")
        out.append(
            Prediction(
                instrument_id=iid,
                prob_up=round(p, 2),
                direction="up" if p >= 50 else "down",
                rationale_ko=str(it.get("rationale_ko", "")).strip(),
                rationale_en=str(it.get("rationale_en", "")).strip(),
                evidence_article_ids=[a for a in it.get("evidence_article_ids", []) if a in allowed],
            )
        )
    return out


def score_direction(predicted: str, reference_close: float, actual_close: float) -> tuple[str, bool | None]:
    """Actual move vs the previous session's close. An unchanged close is `flat` and not counted."""
    if actual_close > reference_close:
        actual = "up"
    elif actual_close < reference_close:
        actual = "down"
    else:
        return "flat", None
    return actual, actual == predicted


class Repo(Protocol):
    async def instruments(self, country: str) -> list[dict]: ...
    async def recent_bars(self, instrument_id: str, before: date, n: int) -> list[dict]: ...
    async def recent_articles(self, since: datetime, until: datetime, limit: int) -> list[dict]: ...
    async def insert_predictions(self, rows: list[dict]) -> int: ...
    async def pending_predictions(self, until: date) -> list[dict]: ...
    async def bars_for_scoring(self, instrument_id: str, target: date) -> tuple[tuple[str, float] | None, float | None, bool]: ...
    async def mark_scored(self, prediction_id: str, fields: dict) -> None: ...


def _log(event: str, **data) -> None:
    print(json.dumps({"t": datetime.now(timezone.utc).isoformat(), "event": event, **data}, ensure_ascii=False), flush=True)


# A single Gemini 5xx used to drop the whole day's forecast (11/17 US, 11/19·11/24 KR): the 07:20 run failed and the
# late GitHub schedule stored it after the open. Retry a few times — still well before the open (07:20 → 09:00 KST).
RETRY_WAITS_SECONDS = (20, 60)


async def _complete_with_retry(provider: LLMProvider, system: str, user: str, ids: list[str], article_ids: list[str], sleep):
    """Ask the model, retrying temporary provider errors and unusable output. Permanent errors (auth, bad request) are not retried."""
    for attempt in range(len(RETRY_WAITS_SECONDS) + 1):
        try:
            result = await provider.complete(system=system, user=user, json_schema=PREDICTION_JSON_SCHEMA)
            return result, parse_prediction_output(result.text, ids, article_ids)
        except (ProviderError, ValueError) as exc:
            retryable = exc.retryable if isinstance(exc, ProviderError) else True
            if not retryable or attempt == len(RETRY_WAITS_SECONDS):
                raise
            wait = RETRY_WAITS_SECONDS[attempt]
            _log("predict_retry", attempt=attempt + 1, error=getattr(exc, "code", None) or str(exc), wait_seconds=wait)
            await sleep(wait)
    raise AssertionError("unreachable")


async def run_predict(market: str, now: datetime, repo: Repo, provider: LLMProvider, *, sleep=asyncio.sleep) -> int:
    session = market_session(market, now)
    if session.target_date is None:
        _log("predict_skip", market=market, reason="weekend")
        return 0
    target = session.target_date
    instruments = await repo.instruments(market)
    if not instruments:
        raise RuntimeError(f"no supported instruments for {market}")
    ids = [i["id"] for i in instruments]
    bars = {i: await repo.recent_bars(i, target, PRICE_DAYS) for i in ids}
    context = {}
    for inst in await repo.instruments(MARKETS[market]["context"]):
        context[inst["id"]] = await repo.recent_bars(inst["id"], target, 3)
    articles = await repo.recent_articles(now - NEWS_WINDOW, now, NEWS_LIMIT)
    article_ids = [a["id"] for a in articles]

    system, user = build_prompt(market, target, instruments, bars, context, articles)
    result, preds = await _complete_with_retry(provider, system, user, ids, article_ids, sleep)

    rows = [
        {
            "instrument_id": p.instrument_id,
            "market": market,
            "target_date": target.isoformat(),
            "prob_up": p.prob_up,
            "direction": p.direction,
            "rationale": {"ko": p.rationale_ko, "en": p.rationale_en},
            "evidence_article_ids": p.evidence_article_ids,
            "news_count": len(articles),
            "input_snapshot": {"closes": {i: bars[i][-5:] for i in ids}, "context": context, "article_ids": article_ids},
            "model": result.model,
            "prompt_version": PROMPT_VERSION,
            "market_open_at": session.open_utc.isoformat(),
            "before_open": session.before_open,  # hint; the database decides with its own clock
        }
        for p in preds
    ]
    stored = await repo.insert_predictions(rows)
    _log("predict_done", market=market, target_date=target.isoformat(), stored=stored, skipped_existing=len(rows) - stored,
         model=result.model, news=len(articles), tokens={"in": result.input_tokens, "out": result.output_tokens},
         before_open=session.before_open)
    return stored


async def run_score(today: date, repo: Repo) -> dict:
    counts = {"scored": 0, "no_session": 0, "waiting": 0}
    for p in await repo.pending_predictions(today):
        target = date.fromisoformat(p["target_date"])
        ref, actual_close, later = await repo.bars_for_scoring(p["instrument_id"], target)
        if actual_close is not None and ref is not None:
            actual, hit = score_direction(p["direction"], float(ref[1]), float(actual_close))
            await repo.mark_scored(p["id"], {
                "score_status": "scored", "reference_date": ref[0], "reference_close": float(ref[1]),
                "actual_close": float(actual_close), "actual_direction": actual, "hit": hit,
                "scored_at": datetime.now(timezone.utc).isoformat(),
            })
            counts["scored"] += 1
        elif actual_close is None and later:
            await repo.mark_scored(p["id"], {"score_status": "no_session", "scored_at": datetime.now(timezone.utc).isoformat()})
            counts["no_session"] += 1
        else:
            counts["waiting"] += 1
    _log("score_done", **counts)
    return counts


class SupabaseRepo:
    """PostgREST access with the service key (worker only; never shipped to browsers)."""

    def __init__(self, url: str, service_key: str) -> None:
        import httpx

        self._http = httpx.AsyncClient(base_url=url.rstrip("/") + "/rest/v1", headers={"apikey": service_key}, timeout=30)

    async def _get(self, path: str, params: dict) -> list[dict]:
        r = await self._http.get(path, params=params)
        r.raise_for_status()
        return r.json()

    async def instruments(self, country: str) -> list[dict]:
        return await self._get("/instruments", {"select": "id,symbol,name_ko,country_code", "country_code": f"eq.{country}", "supported": "eq.true", "order": "id"})

    async def recent_bars(self, instrument_id: str, before: date, n: int) -> list[dict]:
        rows = await self._get("/market_bars", {"select": "trading_date,close", "instrument_id": f"eq.{instrument_id}", "trading_date": f"lt.{before.isoformat()}", "order": "trading_date.desc", "limit": str(n)})
        return list(reversed(rows))

    async def recent_articles(self, since: datetime, until: datetime, limit: int) -> list[dict]:
        rows = await self._get("/articles", {"select": "id,title,source,first_seen_at,latest_analysis_id", "status": "eq.visible", "and": f"(first_seen_at.gte.{since.isoformat()},first_seen_at.lt.{until.isoformat()})", "order": "first_seen_at.desc", "limit": str(limit)})
        analysis_ids = [r["latest_analysis_id"] for r in rows if r.get("latest_analysis_id")]
        summaries: dict[str, str] = {}
        if analysis_ids:
            locs = await self._get("/article_localizations", {"select": "analysis_id,translated_title", "language": "eq.ko", "analysis_id": f"in.({','.join(analysis_ids)})"})
            summaries = {l["analysis_id"]: l["translated_title"] for l in locs}
        return [{"id": r["id"], "title": r["title"], "source": r["source"], "first_seen_at": r["first_seen_at"], "summary_ko": summaries.get(r.get("latest_analysis_id"))} for r in rows]

    async def insert_predictions(self, rows: list[dict]) -> int:
        r = await self._http.post("/predictions", params={"on_conflict": "instrument_id,target_date"}, json=rows, headers={"Prefer": "return=representation,resolution=ignore-duplicates"})
        r.raise_for_status()
        return len(r.json())

    async def pending_predictions(self, until: date) -> list[dict]:
        return await self._get("/predictions", {"select": "id,instrument_id,target_date,direction", "score_status": "eq.pending", "target_date": f"lte.{until.isoformat()}", "order": "target_date"})

    async def bars_for_scoring(self, instrument_id: str, target: date):
        upto = await self._get("/market_bars", {"select": "trading_date,close", "instrument_id": f"eq.{instrument_id}", "trading_date": f"lte.{target.isoformat()}", "order": "trading_date.desc", "limit": "2"})
        later = await self._get("/market_bars", {"select": "trading_date", "instrument_id": f"eq.{instrument_id}", "trading_date": f"gt.{target.isoformat()}", "limit": "1"})
        if upto and upto[0]["trading_date"] == target.isoformat():
            ref = (upto[1]["trading_date"], float(upto[1]["close"])) if len(upto) > 1 else None
            return ref, float(upto[0]["close"]), bool(later)
        ref = (upto[0]["trading_date"], float(upto[0]["close"])) if upto else None
        return ref, None, bool(later)

    async def mark_scored(self, prediction_id: str, fields: dict) -> None:
        r = await self._http.patch("/predictions", params={"id": f"eq.{prediction_id}"}, json=fields)
        r.raise_for_status()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.predict")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("predict")
    p.add_argument("--market", choices=sorted(MARKETS), required=True)
    sub.add_parser("score")
    args = parser.parse_args(argv)

    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        _log("fatal", error="missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY")
        return 1
    repo = SupabaseRepo(url, key)
    try:
        if args.cmd == "score":
            today = datetime.now(ZoneInfo("Asia/Seoul")).date()
            asyncio.run(run_score(today, repo))
            return 0
        from .config import get_settings
        from .main import default_provider_factory

        provider = default_provider_factory(get_settings())
        asyncio.run(run_predict(args.market, datetime.now(timezone.utc), repo, provider))
        return 0
    except (ProviderError, ValueError, RuntimeError) as exc:
        _log("fatal", error=getattr(exc, "code", None) or str(exc))
        return 1
    except Exception as exc:  # network/HTTP errors; never print secrets (messages carry no keys)
        _log("fatal", error=type(exc).__name__, detail=str(exc)[:200])
        return 1


if __name__ == "__main__":
    sys.exit(main())
