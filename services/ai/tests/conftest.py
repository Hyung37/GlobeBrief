from __future__ import annotations

import copy
import json
from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.fakes import FakeProvider

TOKEN = "test-service-token-not-a-secret"
AUTH = {"Authorization": f"Bearer {TOKEN}"}

# Synthetic fixtures — not real news, not a real policy.
TITLE = "🇰🇷 삼성전자, 반도체 투자 10조원 확대"
TEXT = "🇰🇷 삼성전자는 2026년 평택 공장에 10조원을 추가 투자한다고 밝혔다. 회사는 3분기 실적도 공개했다."


def base_request(**overrides) -> dict:
    req = {
        "request_id": "job-1",
        "article": {
            "id": "article-1",
            "language": "ko",
            "title": TITLE,
            "text": TEXT,
            "analysis_basis": "full_text",
            "published_at": "2026-10-14T01:00:00Z",
        },
        "target_languages": ["ko", "en"],
        "candidate_entities": [
            {"id": "ent-sec", "type": "company", "name": "삼성전자", "aliases": ["Samsung Electronics"], "country_code": "KR"},
            {"id": "ent-hynix", "type": "company", "name": "SK하이닉스", "aliases": ["SK hynix"], "country_code": "KR"},
        ],
        "approved_relations": [
            {
                "id": "rel-1",
                "from_entity_id": "ent-hynix",
                "to_entity_id": "ind-semis",
                "relation_type": "member_of_industry",
                "scope": {"region": "KR"},
                "evidence_text": "synthetic relation",
                "valid_from": "2026-01-01",
                "valid_to": "2026-12-31",
            }
        ],
        "prompt_version": "article-v2",
    }
    for key, value in overrides.items():
        req[key] = value
    return req


def good_output() -> dict:
    """A model output that passes every rule for base_request()."""
    q_title = "삼성전자"
    q_text = "삼성전자는 2026년 평택 공장에 10조원을 추가 투자한다고 밝혔다."
    t_start = TITLE.index(q_title)
    x_start = TEXT.index(q_text)
    return {
        "evidence": [
            {"id": "e1", "field": "title", "start": t_start, "end": t_start + len(q_title), "quote": q_title},
            {"id": "e2", "field": "text", "start": x_start, "end": x_start + len(q_text), "quote": q_text},
        ],
        "summaries": [
            {"language": "ko", "title": "삼성전자 투자 확대", "key_points": ["삼성전자가 평택에 10조원 추가 투자"], "evidence_refs": ["e2"]},
            {"language": "en", "title": "Samsung Electronics expands investment", "key_points": ["Adds 10 trillion won in 2026"], "evidence_refs": ["e2"]},
        ],
        "translations": [
            {"language": "en", "title": "Samsung Electronics expands chip investment by 10 trillion won",
             "text": "Samsung Electronics said it will invest an additional 10 trillion won in its Pyeongtaek plant in 2026. It also released Q3 results.",
             "scope": "full_text", "omitted": False}
        ],
        "countries": [{"code": "KR", "role": "occurrence", "evidence_refs": ["e2"]}],
        "entities": [{"entity_id": "ent-sec", "role": "subject", "evidence_refs": ["e1", "e2"]}],
        "matches": [
            {"target_entity_id": "ent-sec", "type": "direct", "relevance": "high", "importance": "high",
             "explanation": {"ko": "기사가 삼성전자의 투자를 직접 보도함", "en": "The article directly reports Samsung Electronics' investment"},
             "article_evidence_refs": ["e1", "e2"], "relation_ids": [], "uncertainty": None},
            {"target_entity_id": "ent-hynix", "type": "none", "relevance": "low", "importance": "normal",
             "explanation": {"ko": "언급 없음", "en": "Not mentioned"},
             "article_evidence_refs": [], "relation_ids": [], "uncertainty": None},
        ],
        "event": {"type": "investment", "actors": ["ent-sec"], "targets": [], "occurred_at": None, "new_facts": ["10조원 추가 투자"]},
    }


@pytest.fixture(autouse=True)
def provider_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("AI_MODE", "AI_PROVIDER", "AI_MODEL", "AI_API_KEY", "AI_SERVICE_TOKEN", "AI_DAILY_TOKEN_BUDGET"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("AI_MODE", "provider")
    monkeypatch.setenv("AI_PROVIDER", "anthropic")
    monkeypatch.setenv("AI_API_KEY", "dummy-key-for-config-check-only")
    monkeypatch.setenv("AI_SERVICE_TOKEN", TOKEN)


@pytest.fixture
def make_client() -> Callable[[FakeProvider | None], TestClient]:
    def _make(fake: FakeProvider | None = None) -> TestClient:
        def factory(_settings):
            if fake is None:
                raise AssertionError("provider must not be called in this test")
            return fake

        return TestClient(create_app(provider_factory=factory))

    return _make


def dumps(obj: dict) -> str:
    return json.dumps(copy.deepcopy(obj), ensure_ascii=False)
