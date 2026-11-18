"""Pydantic v2 models for docs/contracts/ai-analyze-article.md (prompt_version article-v2).

Offsets everywhere are Unicode code point indices (Python str indexing), start inclusive,
end exclusive.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PROMPT_VERSION = "article-v2"
MAX_TEXT_CODE_POINTS = 8000
MAX_CANDIDATES = 20
MAX_RELATIONS = 50

Language = Literal["ko", "en"]
AnalysisBasis = Literal["full_text", "excerpt", "title_only"]
EntityType = Literal["country", "company", "industry", "event", "instrument"]
EvidenceField = Literal["title", "text"]
TranslationScope = Literal["title", "excerpt", "full_text"]
CountryRole = Literal["occurrence", "participant", "background"]
EntityRole = Literal["subject", "object", "participant", "background"]
MatchType = Literal["direct", "indirect", "none", "insufficient"]
Relevance = Literal["high", "medium", "low"]
Importance = Literal["high", "normal"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --------------------------------------------------------------------------- request


def parse_published_at(value: str) -> datetime:
    """ISO-8601 datetime (or bare date). Naive values are treated as UTC."""
    raw = value.strip()
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        parsed = datetime.combine(date.fromisoformat(raw), datetime.min.time())
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


class Article(_Strict):
    id: str = Field(min_length=1, max_length=200)
    language: Language
    title: str = Field(min_length=1, max_length=500)
    text: str | None = None
    analysis_basis: AnalysisBasis
    published_at: str | None = None

    @field_validator("published_at")
    @classmethod
    def _check_published_at(cls, v: str | None) -> str | None:
        if v is None:
            return None
        try:
            parse_published_at(v)
        except ValueError as exc:
            raise ValueError("published_at must be ISO-8601") from exc
        return v

    @model_validator(mode="after")
    def _basis_matches_text(self) -> "Article":
        if self.analysis_basis == "title_only" and self.text is not None:
            raise ValueError("text must be null when analysis_basis is title_only")
        if self.analysis_basis != "title_only" and not (self.text and self.text.strip()):
            raise ValueError("text is required unless analysis_basis is title_only")
        return self

    def published_date_utc(self) -> date | None:
        if self.published_at is None:
            return None
        return parse_published_at(self.published_at).astimezone(timezone.utc).date()


class CandidateEntity(_Strict):
    id: str = Field(min_length=1, max_length=200)
    type: EntityType
    name: str = Field(min_length=1, max_length=200)
    aliases: list[str] = Field(default_factory=list, max_length=30)
    country_code: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")


class ApprovedRelation(_Strict):
    id: str = Field(min_length=1, max_length=200)
    from_entity_id: str = Field(min_length=1)
    to_entity_id: str = Field(min_length=1)
    relation_type: str = Field(min_length=1, max_length=100)
    scope: dict[str, Any] = Field(default_factory=dict)
    evidence_text: str = Field(max_length=2000)
    valid_from: date | None = None
    valid_to: date | None = None

    def is_valid_on(self, day: date) -> bool:
        if self.valid_from is not None and day < self.valid_from:
            return False
        if self.valid_to is not None and day > self.valid_to:
            return False
        return True


class AnalyzeRequest(_Strict):
    request_id: str = Field(min_length=1, max_length=100)
    article: Article
    target_languages: list[Language] = Field(min_length=1, max_length=2)
    candidate_entities: list[CandidateEntity] = Field(default_factory=list, max_length=MAX_CANDIDATES)
    approved_relations: list[ApprovedRelation] = Field(default_factory=list, max_length=MAX_RELATIONS)
    prompt_version: Literal["article-v2"]

    @model_validator(mode="after")
    def _unique(self) -> "AnalyzeRequest":
        if len(set(self.target_languages)) != len(self.target_languages):
            raise ValueError("target_languages must be unique")
        ids = [e.id for e in self.candidate_entities]
        if len(set(ids)) != len(ids):
            raise ValueError("candidate_entities ids must be unique")
        rids = [r.id for r in self.approved_relations]
        if len(set(rids)) != len(rids):
            raise ValueError("approved_relations ids must be unique")
        return self


# --------------------------------------------------------------------------- model output
# The part of the response the LLM produces. The service adds the envelope fields.


class Evidence(_Strict):
    id: str = Field(min_length=1)
    field: EvidenceField
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    quote: str


class Summary(_Strict):
    language: Language
    title: str
    key_points: list[str]
    evidence_refs: list[str]


class Translation(_Strict):
    language: Language
    title: str
    text: str | None
    scope: TranslationScope
    omitted: bool


class CountryMention(_Strict):
    code: str
    role: CountryRole
    evidence_refs: list[str]


class EntityMention(_Strict):
    entity_id: str
    role: EntityRole
    evidence_refs: list[str]


class Explanation(_Strict):
    ko: str
    en: str


class Match(_Strict):
    target_entity_id: str
    type: MatchType
    relevance: Relevance
    importance: Importance
    explanation: Explanation
    article_evidence_refs: list[str]
    relation_ids: list[str]
    uncertainty: str | None


class Event(_Strict):
    type: str | None
    actors: list[str]
    targets: list[str]
    occurred_at: str | None
    new_facts: list[str]


class ModelOutput(_Strict):
    evidence: list[Evidence]
    summaries: list[Summary]
    translations: list[Translation]
    countries: list[CountryMention]
    entities: list[EntityMention]
    matches: list[Match]
    event: Event | None


# --------------------------------------------------------------------------- response


class AnalyzedRange(_Strict):
    field: EvidenceField
    start: int
    end: int
    truncated: bool


class Usage(_Strict):
    input_tokens: int
    output_tokens: int
    estimated: bool


class ValidationIssue(_Strict):
    code: str
    detail: str


class ValidationResult(_Strict):
    status: Literal["passed", "failed"]
    issues: list[ValidationIssue]


class AnalyzeResponse(ModelOutput):
    request_id: str
    article_id: str
    analysis_basis: AnalysisBasis
    analyzed_range: AnalyzedRange
    usage: Usage
    model: str
    prompt_version: Literal["article-v2"]
    validation: ValidationResult


# JSON schema handed to the provider's structured-output mode. Hand-written (rather than
# ModelOutput.model_json_schema()) to stay inside the subset structured outputs accept.
def _arr(items: dict) -> dict:
    return {"type": "array", "items": items}


def _obj(props: dict) -> dict:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


_STR = {"type": "string"}
_NULLABLE_STR = {"anyOf": [{"type": "string"}, {"type": "null"}]}
_LANG = {"type": "string", "enum": ["ko", "en"]}

MODEL_OUTPUT_JSON_SCHEMA: dict = _obj(
    {
        "evidence": _arr(
            _obj(
                {
                    "id": _STR,
                    "field": {"type": "string", "enum": ["title", "text"]},
                    "start": {"type": "integer"},
                    "end": {"type": "integer"},
                    "quote": _STR,
                }
            )
        ),
        "summaries": _arr(
            _obj({"language": _LANG, "title": _STR, "key_points": _arr(_STR), "evidence_refs": _arr(_STR)})
        ),
        "translations": _arr(
            _obj(
                {
                    "language": _LANG,
                    "title": _STR,
                    "text": _NULLABLE_STR,
                    # article-v2: 제목만 번역한다 (본문 번역은 기사의 2차적 저작물이라 만들지 않는다)
                    "scope": {"type": "string", "enum": ["title"]},
                    "omitted": {"type": "boolean"},
                }
            )
        ),
        "countries": _arr(
            _obj(
                {
                    "code": _STR,
                    "role": {"type": "string", "enum": ["occurrence", "participant", "background"]},
                    "evidence_refs": _arr(_STR),
                }
            )
        ),
        "entities": _arr(
            _obj(
                {
                    "entity_id": _STR,
                    "role": {"type": "string", "enum": ["subject", "object", "participant", "background"]},
                    "evidence_refs": _arr(_STR),
                }
            )
        ),
        "matches": _arr(
            _obj(
                {
                    "target_entity_id": _STR,
                    "type": {"type": "string", "enum": ["direct", "indirect", "none", "insufficient"]},
                    "relevance": {"type": "string", "enum": ["high", "medium", "low"]},
                    "importance": {"type": "string", "enum": ["high", "normal"]},
                    "explanation": _obj({"ko": _STR, "en": _STR}),
                    "article_evidence_refs": _arr(_STR),
                    "relation_ids": _arr(_STR),
                    "uncertainty": _NULLABLE_STR,
                }
            )
        ),
        "event": {
            "anyOf": [
                _obj(
                    {
                        "type": _NULLABLE_STR,
                        "actors": _arr(_STR),
                        "targets": _arr(_STR),
                        "occurred_at": _NULLABLE_STR,
                        "new_facts": _arr(_STR),
                    }
                ),
                {"type": "null"},
            ]
        },
    }
)
