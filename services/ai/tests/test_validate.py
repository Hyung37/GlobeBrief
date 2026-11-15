"""Contract validation rules 1-8 (docs/contracts/ai-analyze-article.md)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.analyzer import resolve_offsets
from app.schemas import AnalyzeRequest, ModelOutput
from app.validate import claimed_numbers, extract_numbers, source_numbers, validate_output
from tests.conftest import TEXT, TITLE, base_request, good_output


def run(req: dict | None = None, out: dict | None = None, text: str | None = "__default__"):
    request = AnalyzeRequest.model_validate(req or base_request())
    analyzed = request.article.text if text == "__default__" else text
    return validate_output(request, analyzed, ModelOutput.model_validate(out or good_output()))


def codes(issues) -> list[str]:
    return [i.code for i in issues]


def test_good_output_passes():
    assert run() == []


# ---- Rule 1 ---------------------------------------------------------------------------


def test_unknown_match_target_fails():
    out = good_output()
    out["matches"][0]["target_entity_id"] = "ent-invented"
    assert "UNKNOWN_ENTITY_ID" in codes(run(out=out))


def test_unknown_entity_mention_fails():
    out = good_output()
    out["entities"][0]["entity_id"] = "samsung-group"
    assert "UNKNOWN_ENTITY_ID" in codes(run(out=out))


@pytest.mark.parametrize("code", ["kr", "KOR", "XX", "UK"])
def test_invalid_country_code_fails(code):
    out = good_output()
    out["countries"][0]["code"] = code
    assert "INVALID_COUNTRY_CODE" in codes(run(out=out))


def test_bad_enum_rejected_by_schema():
    out = good_output()
    out["matches"][0]["type"] = "probable"
    with pytest.raises(Exception):
        ModelOutput.model_validate(out)


# ---- Rule 2: code point offsets incl. Korean + emoji ------------------------------------


def test_emoji_flag_offsets_are_code_points():
    # "🇰🇷" is two code points (regional indicators) but four UTF-16 units.
    assert TITLE.startswith("🇰🇷 삼성전자")
    assert TITLE[3:7] == "삼성전자"
    out = good_output()
    out["evidence"][0].update(start=3, end=7, quote="삼성전자")
    assert run(out=out) == []


def test_utf16_offsets_fail_validation():
    out = good_output()
    out["evidence"][0].update(start=5, end=9, quote="삼성전자")  # UTF-16 indices
    assert "EVIDENCE_QUOTE_MISMATCH" in codes(run(out=out))


def test_resolver_fixes_utf16_offsets_to_code_points():
    request = AnalyzeRequest.model_validate(base_request())
    out = good_output()
    out["evidence"][0].update(start=5, end=9, quote="삼성전자")
    fixed = resolve_offsets(ModelOutput.model_validate(out), request.article.title, request.article.text)
    assert (fixed.evidence[0].start, fixed.evidence[0].end) == (3, 7)
    assert validate_output(request, request.article.text, fixed) == []


def test_resolver_picks_occurrence_nearest_hint():
    text = "삼성전자 A. 삼성전자 B."
    request = AnalyzeRequest.model_validate(base_request(article={**base_request()["article"], "text": text}))
    out = good_output()
    out["evidence"][1].update(start=9, end=12, quote="삼성전자")
    fixed = resolve_offsets(ModelOutput.model_validate(out), request.article.title, text)
    assert fixed.evidence[1].start == 8


def test_resolver_fixes_end_past_the_field_when_the_quote_is_exact():
    # Real failure (11/15, yna RSS): the model quoted the whole title correctly but ended the
    # range one code point past its length. Python slicing clamps, so the quote looked exact and
    # was left unresolved, then validation rejected the range.
    request = AnalyzeRequest.model_validate(base_request())
    title = request.article.title
    out = good_output()
    out["evidence"][0].update(field="title", start=0, end=len(title) + 1, quote=title)
    fixed = resolve_offsets(ModelOutput.model_validate(out), title, request.article.text)
    assert (fixed.evidence[0].start, fixed.evidence[0].end) == (0, len(title))
    assert "EVIDENCE_OUT_OF_RANGE" not in codes(validate_output(request, request.article.text, fixed))


def test_quote_not_in_source_fails_even_after_resolver():
    request = AnalyzeRequest.model_validate(base_request())
    out = good_output()
    out["evidence"][1].update(quote="삼성그룹은 투자를 철회했다.")
    fixed = resolve_offsets(ModelOutput.model_validate(out), request.article.title, request.article.text)
    assert "EVIDENCE_QUOTE_MISMATCH" in codes(validate_output(request, request.article.text, fixed))


def test_evidence_out_of_range_fails():
    out = good_output()
    out["evidence"][1].update(start=0, end=len(TEXT) + 5)
    assert "EVIDENCE_OUT_OF_RANGE" in codes(run(out=out))


def test_unknown_evidence_ref_fails():
    out = good_output()
    out["matches"][0]["article_evidence_refs"] = ["e9"]
    assert "EVIDENCE_REF_NOT_FOUND" in codes(run(out=out))


def test_duplicate_evidence_id_fails():
    out = good_output()
    out["evidence"][1]["id"] = "e1"
    assert "EVIDENCE_ID_DUPLICATE" in codes(run(out=out))


def test_text_evidence_checked_against_truncated_text():
    out = good_output()
    # Text evidence is valid against the full text but the analyzed (truncated) text is shorter.
    assert "EVIDENCE_OUT_OF_RANGE" in codes(run(out=out, text=TEXT[:10]))


# ---- Rule 3: relations ------------------------------------------------------------------


def _indirect_output(relation_ids: list[str]) -> dict:
    out = good_output()
    out["matches"][1] = {
        "target_entity_id": "ent-hynix", "type": "indirect", "relevance": "medium", "importance": "normal",
        "explanation": {"ko": "추론: 반도체 산업 관계", "en": "Inference via industry relation"},
        "article_evidence_refs": ["e2"], "relation_ids": relation_ids, "uncertainty": "industry-level link only",
    }
    return out


def test_indirect_with_valid_relation_passes():
    assert run(out=_indirect_output(["rel-1"])) == []


def test_unknown_relation_fails():
    assert "RELATION_NOT_FOUND" in codes(run(out=_indirect_output(["rel-invented"])))


def test_expired_relation_fails():
    req = base_request()
    req["approved_relations"][0]["valid_to"] = "2026-10-13"  # article published 2026-10-14
    assert "RELATION_NOT_VALID_AT_PUBLISHED_AT" in codes(run(req=req, out=_indirect_output(["rel-1"])))


def test_not_yet_valid_relation_fails():
    req = base_request()
    req["approved_relations"][0]["valid_from"] = "2026-10-15"
    assert "RELATION_NOT_VALID_AT_PUBLISHED_AT" in codes(run(req=req, out=_indirect_output(["rel-1"])))


def test_relation_valid_on_boundary_day_passes():
    req = base_request()
    req["approved_relations"][0]["valid_to"] = "2026-10-14"
    assert run(req=req, out=_indirect_output(["rel-1"])) == []


def test_published_at_compared_as_utc_date():
    req = base_request()
    # 08:00 KST on the 14th is 23:00 UTC on the 13th.
    req["article"]["published_at"] = "2026-10-14T08:00:00+09:00"
    req["approved_relations"][0]["valid_from"] = "2026-10-14"
    assert "RELATION_NOT_VALID_AT_PUBLISHED_AT" in codes(run(req=req, out=_indirect_output(["rel-1"])))


def test_time_bounded_relation_without_published_at_fails():
    req = base_request()
    req["article"]["published_at"] = None
    assert "RELATION_VALIDITY_UNKNOWN" in codes(run(req=req, out=_indirect_output(["rel-1"])))


def test_open_ended_relation_without_published_at_passes():
    req = base_request()
    req["article"]["published_at"] = None
    req["approved_relations"][0]["valid_from"] = None
    req["approved_relations"][0]["valid_to"] = None
    assert run(req=req, out=_indirect_output(["rel-1"])) == []


# ---- Rules 4, 5 -------------------------------------------------------------------------


def test_indirect_without_relation_fails():
    assert "INDIRECT_WITHOUT_RELATION" in codes(run(out=_indirect_output([])))


def test_indirect_without_article_evidence_fails():
    out = _indirect_output(["rel-1"])
    out["matches"][1]["article_evidence_refs"] = []
    assert "INDIRECT_WITHOUT_ARTICLE_EVIDENCE" in codes(run(out=out))


def test_direct_without_article_evidence_fails():
    out = good_output()
    out["matches"][0]["article_evidence_refs"] = []
    assert "DIRECT_WITHOUT_ARTICLE_EVIDENCE" in codes(run(out=out))


# ---- Rule 6: title_only -----------------------------------------------------------------


def _title_only_request() -> dict:
    req = base_request()
    req["article"]["analysis_basis"] = "title_only"
    req["article"]["text"] = None
    return req


def _title_only_output() -> dict:
    out = good_output()
    out["evidence"] = [out["evidence"][0]]
    for s in out["summaries"]:
        s["evidence_refs"] = ["e1"]
        s["key_points"] = ["삼성전자 반도체 투자 10조원 확대"]
    out["translations"] = [{"language": "en", "title": "Samsung Electronics expands chip investment by 10 trillion won", "text": None, "scope": "title", "omitted": False}]
    out["countries"][0]["evidence_refs"] = ["e1"]
    out["entities"][0]["evidence_refs"] = ["e1"]
    out["matches"][0]["article_evidence_refs"] = ["e1"]
    out["matches"][1].update(type="insufficient")
    return out


def test_title_only_valid_output_passes():
    assert run(req=_title_only_request(), out=_title_only_output(), text=None) == []


def test_title_only_indirect_fails():
    out = _title_only_output()
    out["matches"][1].update(type="indirect", relevance="medium", article_evidence_refs=["e1"], relation_ids=["rel-1"])
    assert "TITLE_ONLY_INDIRECT" in codes(run(req=_title_only_request(), out=out, text=None))


def test_title_only_translation_scope_and_text_fail():
    out = _title_only_output()
    out["translations"][0].update(scope="full_text", text="Some translated body")
    found = codes(run(req=_title_only_request(), out=out, text=None))
    assert "TITLE_ONLY_TRANSLATION_SCOPE" in found
    assert "TITLE_ONLY_TRANSLATION_TEXT" in found


def test_title_only_text_evidence_fails():
    out = _title_only_output()
    out["evidence"].append({"id": "e2", "field": "text", "start": 0, "end": 2, "quote": "🇰🇷"})
    assert "EVIDENCE_FIELD_UNAVAILABLE" in codes(run(req=_title_only_request(), out=out, text=None))


# ---- Rule 7: numbers --------------------------------------------------------------------


def test_invented_number_in_key_points_fails():
    out = good_output()
    out["summaries"][0]["key_points"].append("영업이익 25% 증가")
    found = run(out=out)
    assert "NUMBER_NOT_IN_SOURCE" in codes(found)
    assert "25" in found[0].detail


def test_invented_number_in_translation_fails():
    out = good_output()
    out["translations"][0]["text"] += " Shares rose 4.5%."
    assert "NUMBER_NOT_IN_SOURCE" in codes(run(out=out))


def test_invented_number_in_translation_title_fails():
    out = good_output()
    out["translations"][0]["title"] = "Samsung to invest $7.5 billion"
    assert "NUMBER_NOT_IN_SOURCE" in codes(run(out=out))


def test_number_normalization():
    assert extract_numbers("1,234,567 and 03 and 2.50 and １０") == {"1234567", "3", "2.5", "10"}
    assert extract_numbers("2026-10-14") == {"2026", "10", "14"}


def test_reformatted_source_number_passes():
    req = base_request()
    req["article"]["text"] = TEXT + " 매출은 1234억원."
    out = good_output()
    out["summaries"][1]["key_points"].append("Revenue of 1,234 hundred-million won")
    assert run(req=req, out=out) == []



# Korean amounts are written with 만/억/조 units ("4억", "5천800만"); English uses
# million/billion ("400 million"). The same amount must be accepted in either form, and a wrong
# scale must still fail. Cases are shared with tests/unit/number-units.test.ts.
NUMBER_UNIT_CASES = json.loads((Path(__file__).resolve().parents[3] / "fixtures" / "number-units.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", NUMBER_UNIT_CASES, ids=[c["why"] for c in NUMBER_UNIT_CASES])
def test_number_units(case):
    extra = claimed_numbers(case["claim"]) - source_numbers(case["source"])
    assert (not extra) == case["ok"], f"{case['claim']!r} vs {case['source']!r}: extra {sorted(extra)}"


def test_korean_amount_translated_to_english_passes():
    req = base_request()
    req["article"]["text"] = TEXT + " 순이익은 4조6천억원이다."
    out = good_output()
    out["summaries"][1]["key_points"].append("Net profit was 4.6 trillion won")
    assert run(req=req, out=out) == []


def test_korean_amount_with_wrong_scale_fails():
    req = base_request()
    req["article"]["text"] = TEXT + " 순이익은 4조6천억원이다."
    out = good_output()
    out["summaries"][1]["key_points"].append("Net profit was 4.6 billion won")
    assert "NUMBER_NOT_IN_SOURCE" in codes(run(req=req, out=out))

# ---- Rule 8 -----------------------------------------------------------------------------


@pytest.mark.parametrize("match_type", ["none", "insufficient"])
@pytest.mark.parametrize("relevance", ["medium", "high"])
def test_non_match_must_be_low(match_type, relevance):
    out = good_output()
    out["matches"][1].update(type=match_type, relevance=relevance)
    assert "NON_MATCH_RELEVANCE_NOT_LOW" in codes(run(out=out))
