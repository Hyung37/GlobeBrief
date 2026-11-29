"""Next-day direction predictions (ADR 0004): session timing, output validation, the
before-open rule, never overwriting a stored forecast, and scoring against real closes."""

from __future__ import annotations

import asyncio
import json
from datetime import date, datetime, timezone

import pytest

from app.predict import (
    PROMPT_VERSION,
    build_prompt,
    market_session,
    parse_prediction_output,
    run_predict,
    run_score,
    score_direction,
)
from app.providers.base import LLMResult, ProviderError

KR = ["inst-kospi", "inst-kosdaq"]
US = ["inst-qqq", "inst-spy"]


def utc(*a) -> datetime:
    return datetime(*a, tzinfo=timezone.utc)


# ---- session timing -------------------------------------------------------------------


def test_kr_morning_run_targets_today_and_is_before_open():
    # 2026-11-12 07:40 KST (Thu) = 2026-11-11 22:40 UTC
    s = market_session("KR", utc(2026, 11, 11, 22, 40))
    assert s.target_date == date(2026, 11, 12)
    assert s.before_open is True
    assert s.open_utc == utc(2026, 11, 12, 0, 0)  # 09:00 KST


def test_kr_after_open_is_flagged():
    s = market_session("KR", utc(2026, 11, 12, 0, 5))  # 09:05 KST
    assert s.target_date == date(2026, 11, 12) and s.before_open is False


def test_us_evening_run_targets_us_date_before_open():
    # 2026-11-12 21:30 KST (Thu) = 12:30 UTC = 07:30 EST
    s = market_session("US", utc(2026, 11, 12, 12, 30))
    assert s.target_date == date(2026, 11, 12)
    assert s.before_open is True
    assert s.open_utc == utc(2026, 11, 12, 14, 30)  # 09:30 EST (UTC-5 in November)


def test_weekend_has_no_session():
    assert market_session("KR", utc(2026, 11, 14, 0, 0)).target_date is None  # Sat KST
    assert market_session("US", utc(2026, 11, 15, 15, 0)).target_date is None  # Sun ET


# ---- prompt and output ------------------------------------------------------------------


def _inputs():
    instruments = [{"id": i, "symbol": i.split("-")[1].upper(), "name_ko": i, "country_code": "KR"} for i in KR]
    bars = {i: [{"trading_date": "2026-11-09", "close": 100.0}, {"trading_date": "2026-11-10", "close": 101.0}] for i in KR}
    context = {"inst-spy": [{"trading_date": "2026-11-10", "close": 750.0}, {"trading_date": "2026-11-11", "close": 745.0}]}
    articles = [{"id": "11111111-1111-1111-1111-111111111111", "title": "Fed holds rates", "source": "example.com", "first_seen_at": "2026-11-11T20:00:00Z", "summary_ko": None}]
    return instruments, bars, context, articles


def test_prompt_lists_every_instrument_article_and_overseas_context():
    instruments, bars, context, articles = _inputs()
    system, user = build_prompt("KR", date(2026, 11, 12), instruments, bars, context, articles)
    for i in KR:
        assert i in user
    assert "11111111-1111-1111-1111-111111111111" in user and "Fed holds rates" in user
    assert "inst-spy" in user  # overnight US result goes into the Korean forecast
    assert "투자 조언" in system or "investment advice" in system.lower()


def _output(preds) -> str:
    return json.dumps({"predictions": preds})


def _pred(iid, p=60.0, ev=()):
    return {"instrument_id": iid, "prob_up": p, "rationale_ko": "근거", "rationale_en": "why", "evidence_article_ids": list(ev)}


def test_parse_accepts_exactly_the_market_instruments():
    out = parse_prediction_output(_output([_pred("inst-kospi", 61.5), _pred("inst-kosdaq", 40)]), KR, ["a1"])
    assert {p.instrument_id: p.prob_up for p in out} == {"inst-kospi": 61.5, "inst-kosdaq": 40.0}
    assert [p.direction for p in out] == ["up", "down"]


@pytest.mark.parametrize(
    "preds",
    [
        [_pred("inst-kospi")],  # one missing
        [_pred("inst-kospi"), _pred("inst-kosdaq"), _pred("inst-spy")],  # extra
        [_pred("inst-kospi"), _pred("inst-kospi")],  # duplicate
        [_pred("inst-kospi", 101), _pred("inst-kosdaq")],  # out of range
        [_pred("inst-kospi", -1), _pred("inst-kosdaq")],
    ],
)
def test_parse_rejects_wrong_instrument_sets_and_ranges(preds):
    with pytest.raises(ValueError):
        parse_prediction_output(_output(preds), KR, [])


def test_parse_drops_evidence_ids_that_were_not_provided():
    out = parse_prediction_output(_output([_pred("inst-kospi", ev=["a1", "made-up"]), _pred("inst-kosdaq")]), KR, ["a1"])
    assert out[0].evidence_article_ids == ["a1"]


def test_fifty_percent_is_up():
    out = parse_prediction_output(_output([_pred("inst-kospi", 50), _pred("inst-kosdaq", 49.99)]), KR, [])
    assert [p.direction for p in out] == ["up", "down"]


# ---- scoring ----------------------------------------------------------------------------


def test_score_direction():
    assert score_direction("up", 100.0, 101.0) == ("up", True)
    assert score_direction("up", 100.0, 99.0) == ("down", False)
    assert score_direction("down", 100.0, 99.0) == ("down", True)
    assert score_direction("down", 100.0, 100.0) == ("flat", None)  # unchanged close: not counted


# ---- end to end with fakes --------------------------------------------------------------


class FakeProvider:
    name = "fake"
    model = "fake-model"

    def __init__(self, preds):
        self.preds = preds
        self.calls = 0

    async def complete(self, *, system, user, json_schema):
        self.calls += 1
        return LLMResult(text=_output(self.preds), model="fake-model-001", input_tokens=10, output_tokens=5)


class FakeRepo:
    def __init__(self):
        self.rows: dict[tuple[str, str], dict] = {}
        self.bars = {
            "inst-kospi": [("2026-11-10", 100.0), ("2026-11-11", 101.0), ("2026-11-12", 99.0)],
            "inst-kosdaq": [("2026-11-10", 50.0), ("2026-11-11", 51.0)],
            "inst-spy": [("2026-11-11", 745.0)],
            "inst-qqq": [("2026-11-11", 680.0)],
        }

    async def instruments(self, country):
        ids = KR if country == "KR" else US
        return [{"id": i, "symbol": i, "name_ko": i, "country_code": country} for i in ids]

    async def recent_bars(self, instrument_id, before, n):
        return [{"trading_date": d, "close": c} for d, c in self.bars.get(instrument_id, []) if d < before.isoformat()][-n:]

    async def recent_articles(self, since, until, limit):
        return [{"id": "a1", "title": "t", "source": "s", "first_seen_at": "2026-11-11T20:00:00Z", "summary_ko": None}]

    async def insert_predictions(self, rows):
        n = 0
        for r in rows:
            key = (r["instrument_id"], r["target_date"])
            if key in self.rows:
                continue  # never overwrite a stored forecast
            self.rows[key] = dict(r, score_status="pending")
            n += 1
        return n

    async def pending_predictions(self, until):
        return [dict(r, id=f"{k[0]}|{k[1]}") for k, r in self.rows.items() if r["score_status"] == "pending" and r["target_date"] <= until.isoformat()]

    async def bars_for_scoring(self, instrument_id, target):
        rows = self.bars.get(instrument_id, [])
        on = [c for d, c in rows if d == target.isoformat()]
        before = [(d, c) for d, c in rows if d < target.isoformat()]
        later = any(d > target.isoformat() for d, _ in rows)
        return (before[-1] if before else None), (on[0] if on else None), later

    async def mark_scored(self, prediction_id, fields):
        iid, d = prediction_id.split("|")
        self.rows[(iid, d)].update(fields)


def test_run_predict_stores_once_with_model_and_flags():
    repo, prov = FakeRepo(), FakeProvider([_pred("inst-kospi", 62, ["a1"]), _pred("inst-kosdaq", 45)])
    now = utc(2026, 11, 11, 22, 40)  # 07:40 KST 11/12
    stored = asyncio.run(run_predict("KR", now, repo, prov))
    assert stored == 2
    row = repo.rows[("inst-kospi", "2026-11-12")]
    assert row["prob_up"] == 62 and row["direction"] == "up" and row["before_open"] is True
    assert row["model"] == "fake-model-001" and row["prompt_version"] == PROMPT_VERSION
    assert row["evidence_article_ids"] == ["a1"] and row["news_count"] == 1
    # A second run the same morning never replaces the first forecast.
    prov2 = FakeProvider([_pred("inst-kospi", 10), _pred("inst-kosdaq", 10)])
    assert asyncio.run(run_predict("KR", now, repo, prov2)) == 0
    assert repo.rows[("inst-kospi", "2026-11-12")]["prob_up"] == 62


class FlakyProvider(FakeProvider):
    """Fails with the given outcomes first ("5xx", "auth", "badjson"), then answers normally."""

    def __init__(self, preds, outcomes):
        super().__init__(preds)
        self.outcomes = list(outcomes)

    async def complete(self, *, system, user, json_schema):
        self.calls += 1
        o = self.outcomes.pop(0) if self.outcomes else None
        if o == "5xx":
            raise ProviderError("AI_PROVIDER_ERROR", retryable=True, message="provider status 503")
        if o == "auth":
            raise ProviderError("AI_PROVIDER_AUTH", retryable=False, message="bad key")
        if o == "badjson":
            return LLMResult(text="not json", model="fake-model-001", input_tokens=1, output_tokens=1)
        return LLMResult(text=_output(self.preds), model="fake-model-001", input_tokens=10, output_tokens=5)


KR_PREDS = [_pred("inst-kospi", 55), _pred("inst-kosdaq", 45)]
MORNING = utc(2026, 11, 11, 22, 20)  # 07:20 KST 11/12


# One Gemini 5xx used to drop the whole day's forecast (11/17 US, 11/19·11/24 KR): the 07:20 run failed and the
# delayed GitHub schedule stored it after the open (invalid). The forecast step now retries a few times.
def test_run_predict_retries_temporary_provider_errors():
    repo, prov, waits = FakeRepo(), FlakyProvider(KR_PREDS, ["5xx", "5xx"]), []

    async def sleep(s):
        waits.append(s)

    assert asyncio.run(run_predict("KR", MORNING, repo, prov, sleep=sleep)) == 2
    assert prov.calls == 3 and len(waits) == 2 and all(w > 0 for w in waits)


def test_run_predict_gives_up_after_three_attempts():
    repo, prov = FakeRepo(), FlakyProvider(KR_PREDS, ["5xx", "5xx", "5xx", "5xx"])

    async def sleep(s):
        pass

    with pytest.raises(ProviderError):
        asyncio.run(run_predict("KR", MORNING, repo, prov, sleep=sleep))
    assert prov.calls == 3 and repo.rows == {}


def test_run_predict_does_not_retry_permanent_errors():
    repo, prov = FakeRepo(), FlakyProvider(KR_PREDS, ["auth"])

    async def sleep(s):
        raise AssertionError("must not wait for a permanent error")

    with pytest.raises(ProviderError):
        asyncio.run(run_predict("KR", MORNING, repo, prov, sleep=sleep))
    assert prov.calls == 1


def test_run_predict_retries_unusable_model_output():
    repo, prov = FakeRepo(), FlakyProvider(KR_PREDS, ["badjson"])

    async def sleep(s):
        pass

    assert asyncio.run(run_predict("KR", MORNING, repo, prov, sleep=sleep)) == 2
    assert prov.calls == 2


def test_run_predict_skips_weekends_without_calling_the_model():
    repo, prov = FakeRepo(), FakeProvider([])
    assert asyncio.run(run_predict("KR", utc(2026, 11, 14, 0, 0), repo, prov)) == 0
    assert prov.calls == 0


def test_run_score_marks_hits_and_waits_for_missing_closes():
    repo = FakeRepo()
    repo.rows[("inst-kospi", "2026-11-12")] = {"instrument_id": "inst-kospi", "target_date": "2026-11-12", "direction": "up", "score_status": "pending"}
    repo.rows[("inst-kosdaq", "2026-11-12")] = {"instrument_id": "inst-kosdaq", "target_date": "2026-11-12", "direction": "up", "score_status": "pending"}
    asyncio.run(run_score(date(2026, 11, 13), repo))
    kospi = repo.rows[("inst-kospi", "2026-11-12")]
    assert kospi["score_status"] == "scored"
    assert (kospi["reference_date"], kospi["reference_close"], kospi["actual_close"]) == ("2026-11-11", 101.0, 99.0)
    assert (kospi["actual_direction"], kospi["hit"]) == ("down", False)
    # No 11/12 close for KOSDAQ yet and nothing later: keep waiting, never invent a result.
    assert repo.rows[("inst-kosdaq", "2026-11-12")]["score_status"] == "pending"


def test_run_score_marks_holiday_as_no_session():
    repo = FakeRepo()
    repo.bars["inst-kosdaq"].append(("2026-11-13", 52.0))  # a later session exists, 11/12 has none
    repo.rows[("inst-kosdaq", "2026-11-12")] = {"instrument_id": "inst-kosdaq", "target_date": "2026-11-12", "direction": "up", "score_status": "pending"}
    asyncio.run(run_score(date(2026, 11, 14), repo))
    assert repo.rows[("inst-kosdaq", "2026-11-12")]["score_status"] == "no_session"
