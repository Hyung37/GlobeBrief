import { describe, expect, it } from "vitest";
import type { AnalyzeRequest, AnalyzeResponse } from "@/lib/contracts/ai";
import { validateAnalysis } from "@/lib/pipeline/validate";
import { cpFind } from "@/lib/pipeline/text";

const TEXT =
  "🇺🇸 The US Commerce Department announced export controls covering advanced memory chips made in South Korea, effective 2026-11-01.";

function req(over: Partial<AnalyzeRequest["article"]> = {}): AnalyzeRequest {
  return {
    request_id: "job-1",
    article: {
      id: "a1",
      language: "en",
      title: "US widens memory chip export controls",
      text: TEXT,
      analysis_basis: "excerpt",
      published_at: "2026-10-14T01:00:00Z",
      ...over,
    },
    target_languages: ["ko", "en"],
    candidate_entities: [
      { id: "co-samsung-elec", type: "company", name: "삼성전자", aliases: ["Samsung Electronics"] },
      { id: "co-samsung-group", type: "company", name: "삼성그룹", aliases: ["Samsung Group"] },
    ],
    approved_relations: [
      {
        id: "rel-1",
        from_entity_id: "co-samsung-elec",
        to_entity_id: "ind-memory",
        relation_type: "produces",
        scope: { product: "memory chips", region: "KR" },
        evidence_text: "synthetic",
        valid_from: "2020-01-01",
        valid_to: null,
      },
    ],
    prompt_version: "article-v1",
  };
}

function ev(id: string, quote: string, field: "title" | "text" = "text", source = TEXT) {
  const r = cpFind(source, quote)!;
  return { id, field, start: r.start, end: r.end, quote };
}

function res(over: Partial<AnalyzeResponse> = {}): AnalyzeResponse {
  return {
    request_id: "job-1",
    article_id: "a1",
    analysis_basis: "excerpt",
    analyzed_range: { field: "text", start: 0, end: 10, truncated: false },
    evidence: [ev("e1", "advanced memory chips made in South Korea"), ev("e2", "effective 2026-11-01")],
    summaries: [
      { language: "ko", title: "미국, 메모리 수출 통제 확대", key_points: ["2026-11-01부터 적용"], evidence_refs: ["e2"] },
    ],
    translations: [{ language: "ko", title: "미국, 메모리 칩 수출 통제 확대", text: null, scope: "excerpt", omitted: true }],
    countries: [{ code: "US", role: "participant", evidence_refs: ["e1"] }],
    entities: [],
    matches: [
      {
        target_entity_id: "co-samsung-elec",
        type: "indirect",
        relevance: "high",
        importance: "high",
        explanation: { ko: "한국산 메모리 대상", en: "Targets Korean memory" },
        article_evidence_refs: ["e1"],
        relation_ids: ["rel-1"],
        uncertainty: null,
      },
    ],
    event: null,
    usage: { input_tokens: 1, output_tokens: 1, estimated: false },
    model: "test",
    prompt_version: "article-v1",
    validation: { status: "passed", issues: [] },
    ...over,
  };
}

const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe("validateAnalysis", () => {
  it("accepts a well-formed indirect match with evidence and an approved relation", () => {
    expect(validateAnalysis(req(), res())).toEqual({ ok: true, issues: [] });
  });

  it("rejects schema violations", () => {
    expect(codes(validateAnalysis(req(), { ...res(), matches: [{ type: "maybe" }] }))).toEqual(["SCHEMA"]);
  });

  it("rejects quotes that are not exact code point slices (emoji-shifted offsets)", () => {
    const bad = { ...ev("e1", "advanced memory chips made in South Korea") };
    bad.start += 2; // UTF-16 style offset error
    bad.end += 2;
    expect(codes(validateAnalysis(req(), res({ evidence: [bad, ev("e2", "effective 2026-11-01")] })))).toContain(
      "EVIDENCE_NOT_IN_SOURCE",
    );
  });

  it("rejects indirect without a relation (SC-02: keyword 'chips' alone is not enough)", () => {
    const m = { ...res().matches[0], relation_ids: [] };
    expect(codes(validateAnalysis(req(), res({ matches: [m] })))).toContain("INDIRECT_WITHOUT_EVIDENCE");
  });

  it("rejects relations not supplied in the request (model-invented relations)", () => {
    const m = { ...res().matches[0], relation_ids: ["rel-made-up"] };
    expect(codes(validateAnalysis(req(), res({ matches: [m] })))).toContain("UNKNOWN_RELATION");
  });

  it("rejects relations expired at the article date", () => {
    const r = req();
    r.approved_relations[0].valid_to = "2025-12-31";
    expect(codes(validateAnalysis(r, res()))).toContain("RELATION_NOT_VALID_AT_ARTICLE_DATE");
  });

  it("rejects indirect links and full translations on title-only articles", () => {
    const r = req({ analysis_basis: "title_only", text: null });
    const out = res({
      evidence: [ev("e1", "memory chip export controls", "title", r.article.title)],
      summaries: [],
      matches: [{ ...res().matches[0], article_evidence_refs: ["e1"] }],
      translations: [{ language: "ko", title: "제목", text: "본문 전체 번역", scope: "full_text", omitted: false }],
    });
    const c = codes(validateAnalysis(r, out));
    expect(c).toContain("INDIRECT_ON_TITLE_ONLY");
    expect(c).toContain("TITLE_ONLY_FULL_TRANSLATION");
  });

  it("rejects summary numbers that are not in the source", () => {
    const s = [{ language: "ko" as const, title: "t", key_points: ["피해액 30억 달러"], evidence_refs: [] }];
    expect(codes(validateAnalysis(req(), res({ summaries: s })))).toContain("NUMBER_NOT_IN_SOURCE");
  });

  it("accepts the same amount written with Korean units, rejects a wrong scale", () => {
    const r = req({ text: `${TEXT} The deal is worth $1.5 billion.` });
    const ok = [{ language: "ko" as const, title: "t", key_points: ["계약 규모 15억 달러"], evidence_refs: [] }];
    const bad = [{ language: "ko" as const, title: "t", key_points: ["계약 규모 1.5억 달러"], evidence_refs: [] }];
    expect(codes(validateAnalysis(r, res({ summaries: ok })))).not.toContain("NUMBER_NOT_IN_SOURCE");
    expect(codes(validateAnalysis(r, res({ summaries: bad })))).toContain("NUMBER_NOT_IN_SOURCE");
  });

  it("rejects unknown entities and non-ISO country codes", () => {
    const c = codes(
      validateAnalysis(
        req(),
        res({
          countries: [{ code: "usa", role: "participant", evidence_refs: [] }],
          entities: [{ entity_id: "co-unknown", role: "subject", evidence_refs: [] }],
        }),
      ),
    );
    expect(c).toEqual(expect.arrayContaining(["BAD_COUNTRY", "UNKNOWN_ENTITY"]));
  });

  it("requires none/insufficient matches to be low relevance", () => {
    const m = { ...res().matches[0], type: "insufficient" as const, relation_ids: [], relevance: "medium" as const };
    expect(codes(validateAnalysis(req(), res({ matches: [m] })))).toContain("NON_MATCH_RELEVANCE");
  });
});
