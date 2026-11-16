"""Server-side result validation: rules 1-8 of docs/contracts/ai-analyze-article.md.

`validate_output` never raises for content problems; it returns a list of issues. The
service sets validation.status = "failed" when the list is non-empty.

All offsets are Unicode code point indices. Python `str` indexing is already code-point
based, so `field[start:end]` matches JS `Array.from(field).slice(start, end).join("")`.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable

from .iso_countries import ISO_ALPHA2
from .schemas import AnalyzeRequest, AnalyzeResponse, ModelOutput, ValidationIssue

_NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)*")
_THOUSANDS_RE = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?")


def _issue(code: str, detail: str) -> ValidationIssue:
    return ValidationIssue(code=code, detail=detail)


# --------------------------------------------------------------------------- numbers


def _normalize_number(token: str) -> list[str]:
    if _THOUSANDS_RE.fullmatch(token):
        parts = [token.replace(",", "")]
    else:
        # A comma that is not a thousands separator separates distinct numbers ("3,4").
        parts = token.split(",")
    out: list[str] = []
    for part in parts:
        if not part:
            continue
        integer, _, fraction = part.partition(".")
        integer = integer.lstrip("0") or "0"
        fraction = fraction.rstrip("0")
        out.append(f"{integer}.{fraction}" if fraction else integer)
    return out


def extract_numbers(text: str | None) -> set[str]:
    """Set of normalized numbers in text. NFKC folds full-width digits to ASCII."""
    if not text:
        return set()
    folded = unicodedata.normalize("NFKC", text)
    found: set[str] = set()
    for match in _NUMBER_RE.finditer(folded):
        found.update(_normalize_number(match.group(0)))
    return found


# Amounts written with scale units are compared by value, so "4억" (Korean) and "400 million"
# (English) are the same number, while "400 billion" is not. Mirrors lib/pipeline/text.ts;
# shared cases in fixtures/number-units.json.
_AMOUNT_NUM = r"\d+(?:,\d{3})*(?:\.\d+)?"
_KO_UNIT = r"(?:[천백][만억조]?|[만억조])"
# Groups like "4조", "6천억", "5천", "800만"; a space between groups only if another group follows;
# trailing digits ("1천681") only directly after a unit. "제1조" is an article number. A "." or ","
# blocks only after a digit (decimal/thousands), not after "..." (NFKC of "…").
_KO_AMOUNT_RE = re.compile(
    rf"(?<![제\d])(?<!\d[.,])(?:{_AMOUNT_NUM}{_KO_UNIT}(?: (?={_AMOUNT_NUM}{_KO_UNIT}))?)+(?:{_AMOUNT_NUM})?"
)
_KO_GROUP_RE = re.compile(rf"({_AMOUNT_NUM})([천백])?([만억조])?")
# "58 million", "$2bn", and without a space "1m", "10k".
_EN_AMOUNT_RE = re.compile(
    rf"({_AMOUNT_NUM})(?:\s?(thousand|million|billion|trillion|bn|tn)|(m|k))(?![A-Za-z])", re.IGNORECASE
)
_HALF_RE = re.compile(rf"({_AMOUNT_NUM})(시간|년|개월|달|주|배)반")

_SMALL = {"천": 3, "백": 2}
_BIG = {"만": 4, "억": 8, "조": 12}
_EN_SCALE = {"thousand": 3, "million": 6, "billion": 9, "trillion": 12, "bn": 9, "tn": 12, "m": 6, "k": 3}

# English sources often spell numbers as words that a Korean summary writes as digits
# ("October" → "10월", "third quarter" → "3분기", "five-nation" → "5개국"). These only widen
# what the source allows; a summary's own numbers are still read as digits.
_MONTHS = {
    "January": 1, "February": 2, "March": 3, "April": 4, "May": 5, "June": 6, "July": 7,
    "August": 8, "September": 9, "October": 10, "November": 11, "December": 12,
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "Jun": 6, "Jul": 7, "Aug": 8,
    "Sept": 9, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}  # fmt: skip
_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "hundred": 100, "dozen": 12,
    "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7,
    "eighth": 8, "ninth": 9, "tenth": 10, "eleventh": 11, "twelfth": 12,
}  # fmt: skip
_TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety"
_UNITS = "one|two|three|four|five|six|seven|eight|nine"
# Month names are matched case-sensitively so the verb "may" is not May.
_MONTH_RE = re.compile(rf"(?<![A-Za-z])({'|'.join(_MONTHS)})(?![A-Za-z])")
_WORD_RE = re.compile(
    rf"(?<![A-Za-z])(?:({_TENS})-({_UNITS})|({'|'.join(_NUMBER_WORDS)}))(?:\s+(thousand|million|billion|trillion))?(?![A-Za-z])",
    re.IGNORECASE,
)
_MICRO = 10**6  # values are kept as integer millionths so Python and TS agree exactly


def _micro(num: str, exp: int = 0) -> int:
    """'1.5', 9 → 1.5e9 in millionths (decimals beyond 6 places are dropped)."""
    integer, _, fraction = num.replace(",", "").partition(".")
    return int(integer + fraction[:6].ljust(6, "0")) * 10**exp


def _format_micro(v: int) -> str:
    integer, fraction = divmod(v, _MICRO)
    frac = str(fraction).rjust(6, "0").rstrip("0")
    return f"{integer}.{frac}" if frac else str(integer)


def _ko_amount(text: str) -> int:
    total = group = 0
    for m in _KO_GROUP_RE.finditer(text):
        num, small, big = m.groups()
        value = _micro(num, _SMALL[small]) if small else _micro(num)
        if big:
            total += (group + value) * 10 ** _BIG[big]
            group = 0
        else:
            group += value
    return total + group


def _amounts(text: str) -> tuple[set[str], str]:
    """(values of unit amounts, text with those amounts blanked out)."""
    found: set[str] = set()

    def take(value: int) -> str:
        found.add(_format_micro(value))
        return " "

    text = _KO_AMOUNT_RE.sub(lambda m: take(_ko_amount(m.group(0))), text)
    text = _EN_AMOUNT_RE.sub(lambda m: take(_micro(m.group(1), _EN_SCALE[(m.group(2) or m.group(3)).lower()])), text)
    text = _HALF_RE.sub(lambda m: take(_micro(m.group(1)) + _MICRO // 2), text)
    return found, text


def _word_numbers(text: str) -> set[str]:
    """Months and English number words in the source, as digits."""
    found = {str(_MONTHS[m.group(1)]) for m in _MONTH_RE.finditer(text)}
    for m in _WORD_RE.finditer(text):
        tens, units, word, scale = m.groups()
        n = _NUMBER_WORDS[tens.lower()] + _NUMBER_WORDS[units.lower()] if tens else _NUMBER_WORDS[word.lower()]
        found.add(_format_micro(_micro(str(n), _EN_SCALE[scale.lower()] if scale else 0)))
    return found


def source_numbers(text: str | None) -> set[str]:
    """Numbers a summary may use: bare numbers, unit amounts by value, and English number words."""
    if not text:
        return set()
    folded = unicodedata.normalize("NFKC", text)
    return extract_numbers(folded) | _amounts(folded)[0] | _word_numbers(folded)


def claimed_numbers(text: str | None) -> set[str]:
    """Numbers a summary states: unit amounts by value, other numbers as written."""
    if not text:
        return set()
    values, rest = _amounts(unicodedata.normalize("NFKC", text))
    return values | extract_numbers(rest)


# --------------------------------------------------------------------------- rules


def validate_output(
    request: AnalyzeRequest,
    analyzed_text: str | None,
    output: ModelOutput,
) -> list[ValidationIssue]:
    """Apply contract rules 1-8.

    `analyzed_text` is the exact (possibly truncated) text string sent to the model; evidence
    with field="text" is checked against it. It is None for title_only.
    """
    issues: list[ValidationIssue] = []
    article = request.article
    candidate_ids = {e.id for e in request.candidate_entities}
    relations = {r.id: r for r in request.approved_relations}
    title_only = article.analysis_basis == "title_only"

    # Envelope identity (only present on full responses).
    if isinstance(output, AnalyzeResponse):
        if output.request_id != request.request_id:
            issues.append(_issue("REQUEST_ID_MISMATCH", "request_id differs from request"))
        if output.article_id != article.id:
            issues.append(_issue("ARTICLE_ID_MISMATCH", "article_id differs from request"))

    # ---- Rule 2: evidence quotes and references -------------------------------------
    evidence_ids: set[str] = set()
    for ev in output.evidence:
        if ev.id in evidence_ids:
            issues.append(_issue("EVIDENCE_ID_DUPLICATE", f"evidence id {ev.id!r} is duplicated"))
        evidence_ids.add(ev.id)

        source = article.title if ev.field == "title" else analyzed_text
        if source is None:
            issues.append(_issue("EVIDENCE_FIELD_UNAVAILABLE", f"evidence {ev.id!r} cites field 'text' but no text was analyzed"))
            continue
        if not (0 <= ev.start < ev.end <= len(source)):
            issues.append(
                _issue("EVIDENCE_OUT_OF_RANGE", f"evidence {ev.id!r} range [{ev.start},{ev.end}) invalid for {ev.field} of length {len(source)}")
            )
            continue
        if source[ev.start : ev.end] != ev.quote:
            issues.append(_issue("EVIDENCE_QUOTE_MISMATCH", f"evidence {ev.id!r} quote != {ev.field}[{ev.start}:{ev.end}]"))

    def check_refs(refs: Iterable[str], where: str) -> None:
        for ref in refs:
            if ref not in evidence_ids:
                issues.append(_issue("EVIDENCE_REF_NOT_FOUND", f"{where} references unknown evidence {ref!r}"))

    for i, s in enumerate(output.summaries):
        check_refs(s.evidence_refs, f"summaries[{i}]")
    for i, c in enumerate(output.countries):
        check_refs(c.evidence_refs, f"countries[{i}]")
    for i, e in enumerate(output.entities):
        check_refs(e.evidence_refs, f"entities[{i}]")
    for i, m in enumerate(output.matches):
        check_refs(m.article_evidence_refs, f"matches[{i}]")

    # ---- Rule 1: target IDs and country codes (enums are enforced by the schema) ------
    for i, c in enumerate(output.countries):
        if c.code not in ISO_ALPHA2:
            issues.append(_issue("INVALID_COUNTRY_CODE", f"countries[{i}].code {c.code!r} is not an uppercase ISO 3166-1 alpha-2 code"))
    for i, e in enumerate(output.entities):
        if e.entity_id not in candidate_ids:
            issues.append(_issue("UNKNOWN_ENTITY_ID", f"entities[{i}].entity_id {e.entity_id!r} is not a candidate"))

    published_day = article.published_date_utc()
    for i, m in enumerate(output.matches):
        where = f"matches[{i}]"
        if m.target_entity_id not in candidate_ids:
            issues.append(_issue("UNKNOWN_ENTITY_ID", f"{where}.target_entity_id {m.target_entity_id!r} is not a candidate"))

        # ---- Rule 3: relation existence and validity at published_at date --------------
        for rid in m.relation_ids:
            rel = relations.get(rid)
            if rel is None:
                issues.append(_issue("RELATION_NOT_FOUND", f"{where} cites unknown relation {rid!r}"))
            elif published_day is None:
                if rel.valid_from is not None or rel.valid_to is not None:
                    issues.append(
                        _issue("RELATION_VALIDITY_UNKNOWN", f"{where} cites time-bounded relation {rid!r} but article has no published_at")
                    )
            elif not rel.is_valid_on(published_day):
                issues.append(
                    _issue("RELATION_NOT_VALID_AT_PUBLISHED_AT", f"{where} cites relation {rid!r} not valid on {published_day.isoformat()}")
                )

        # ---- Rules 4, 5: evidence requirements per type -------------------------------
        if m.type == "indirect":
            if not m.article_evidence_refs:
                issues.append(_issue("INDIRECT_WITHOUT_ARTICLE_EVIDENCE", f"{where} is indirect without article evidence"))
            if not m.relation_ids:
                issues.append(_issue("INDIRECT_WITHOUT_RELATION", f"{where} is indirect without an approved relation"))
        elif m.type == "direct" and not m.article_evidence_refs:
            issues.append(_issue("DIRECT_WITHOUT_ARTICLE_EVIDENCE", f"{where} is direct without article evidence"))

        # ---- Rule 6 (matches): title_only forbids indirect ----------------------------
        if title_only and m.type == "indirect":
            issues.append(_issue("TITLE_ONLY_INDIRECT", f"{where} is indirect but analysis_basis is title_only (use insufficient)"))

        # ---- Rule 8: none/insufficient must be low ------------------------------------
        if m.type in ("none", "insufficient") and m.relevance != "low":
            issues.append(_issue("NON_MATCH_RELEVANCE_NOT_LOW", f"{where} is {m.type} with relevance {m.relevance}"))

    # ---- Rule 6 (translations) --------------------------------------------------------
    if title_only:
        for i, t in enumerate(output.translations):
            if t.scope != "title":
                issues.append(_issue("TITLE_ONLY_TRANSLATION_SCOPE", f"translations[{i}].scope must be 'title' for title_only"))
            if t.text is not None:
                issues.append(_issue("TITLE_ONLY_TRANSLATION_TEXT", f"translations[{i}].text must be null for title_only"))

    # ---- Rule 7: numbers must come from the source ------------------------------------
    allowed = source_numbers(article.title) | source_numbers(analyzed_text)
    for i, s in enumerate(output.summaries):
        for j, point in enumerate(s.key_points):
            extra = claimed_numbers(point) - allowed
            if extra:
                issues.append(_issue("NUMBER_NOT_IN_SOURCE", f"summaries[{i}].key_points[{j}] has numbers not in source: {sorted(extra)}"))
    for i, t in enumerate(output.translations):
        extra = (claimed_numbers(t.title) | claimed_numbers(t.text)) - allowed
        if extra:
            issues.append(_issue("NUMBER_NOT_IN_SOURCE", f"translations[{i}] has numbers not in source: {sorted(extra)}"))

    return issues
