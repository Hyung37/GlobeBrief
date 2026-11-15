import { AnalyzeResponse, type AnalyzeRequest } from "../contracts/ai";
import { claimedNumbers, cpSlice, sourceNumbers } from "./text";

export interface ValidationIssue {
  code: string;
  detail: string;
}

const COUNTRY_CODE = /^[A-Z]{2}$/;

/** UTC calendar date, matching services/ai (08:00 KST on the 14th → the 13th). */
function dateOnly(iso: string | null): string | null {
  return iso ? new Date(iso).toISOString().slice(0, 10) : null;
}

/**
 * Worker-side re-validation of an AI result (TRD §8.3, contract rules 1–8).
 * The AI service validates too; the worker never trusts that alone.
 */
export function validateAnalysis(req: AnalyzeRequest, raw: unknown): { ok: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const parsed = AnalyzeResponse.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, issues: [{ code: "SCHEMA", detail: parsed.error.issues.map((i) => i.path.join(".")).join(", ") }] };
  }
  const res = parsed.data;
  const { article } = req;

  if (res.request_id !== req.request_id || res.article_id !== article.id) {
    issues.push({ code: "ID_MISMATCH", detail: "request_id/article_id differ from request" });
  }

  // 2. evidence quotes must be exact slices of the sent strings
  const fields = { title: article.title, text: article.text ?? "" };
  const evidenceIds = new Set<string>();
  for (const ev of res.evidence) {
    evidenceIds.add(ev.id);
    if (ev.end <= ev.start || cpSlice(fields[ev.field], ev.start, ev.end) !== ev.quote) {
      issues.push({ code: "EVIDENCE_NOT_IN_SOURCE", detail: ev.id });
    }
    if (ev.field === "text" && article.text == null) issues.push({ code: "EVIDENCE_NO_TEXT", detail: ev.id });
  }
  const checkRefs = (refs: string[], where: string) => {
    for (const r of refs) if (!evidenceIds.has(r)) issues.push({ code: "UNKNOWN_EVIDENCE_REF", detail: `${where}:${r}` });
  };

  // 1. ids, enums (enums already via schema), country codes
  const candidateIds = new Set(req.candidate_entities.map((e) => e.id));
  for (const c of res.countries) {
    if (!COUNTRY_CODE.test(c.code)) issues.push({ code: "BAD_COUNTRY", detail: c.code });
    checkRefs(c.evidence_refs, `country:${c.code}`);
  }
  for (const e of res.entities) {
    if (!candidateIds.has(e.entity_id)) issues.push({ code: "UNKNOWN_ENTITY", detail: e.entity_id });
    checkRefs(e.evidence_refs, `entity:${e.entity_id}`);
  }
  for (const s of res.summaries) checkRefs(s.evidence_refs, `summary:${s.language}`);

  // 3–5, 8. matches
  const relations = new Map(req.approved_relations.map((r) => [r.id, r]));
  const articleDay = dateOnly(article.published_at);
  for (const m of res.matches) {
    const where = `match:${m.target_entity_id}`;
    if (!candidateIds.has(m.target_entity_id)) issues.push({ code: "UNKNOWN_ENTITY", detail: where });
    checkRefs(m.article_evidence_refs, where);
    for (const rid of m.relation_ids) {
      const rel = relations.get(rid);
      if (!rel) {
        issues.push({ code: "UNKNOWN_RELATION", detail: `${where}:${rid}` });
        continue;
      }
      if (!articleDay && (rel.valid_from || rel.valid_to)) {
        issues.push({ code: "RELATION_VALIDITY_UNKNOWN", detail: `${where}:${rid}` });
      }
      if (articleDay && ((rel.valid_from && articleDay < rel.valid_from) || (rel.valid_to && articleDay > rel.valid_to))) {
        issues.push({ code: "RELATION_NOT_VALID_AT_ARTICLE_DATE", detail: `${where}:${rid}` });
      }
    }
    if (m.type === "indirect") {
      if (m.article_evidence_refs.length === 0 || m.relation_ids.length === 0) {
        issues.push({ code: "INDIRECT_WITHOUT_EVIDENCE", detail: where });
      }
      if (article.analysis_basis === "title_only") issues.push({ code: "INDIRECT_ON_TITLE_ONLY", detail: where });
    }
    if (m.type === "direct" && m.article_evidence_refs.length === 0) {
      issues.push({ code: "DIRECT_WITHOUT_EVIDENCE", detail: where });
    }
    if ((m.type === "none" || m.type === "insufficient") && m.relevance !== "low") {
      issues.push({ code: "NON_MATCH_RELEVANCE", detail: where });
    }
  }

  // 6. title_only translations
  if (article.analysis_basis === "title_only") {
    for (const t of res.translations) {
      if (t.scope !== "title" || t.text !== null) issues.push({ code: "TITLE_ONLY_FULL_TRANSLATION", detail: t.language });
    }
  }

  // 7. numbers must come from the source
  const allowed = new Set(sourceNumbers(`${article.title}\n${article.text ?? ""}`));
  const foreign = (s: string) => claimedNumbers(s).filter((n) => !allowed.has(n));
  for (const s of res.summaries) {
    for (const kp of s.key_points) {
      const bad = foreign(kp);
      if (bad.length) issues.push({ code: "NUMBER_NOT_IN_SOURCE", detail: `summary:${s.language}:${bad.join(",")}` });
    }
  }
  for (const t of res.translations) {
    const bad = foreign(`${t.title}\n${t.text ?? ""}`);
    if (bad.length) issues.push({ code: "NUMBER_NOT_IN_SOURCE", detail: `translation:${t.language}:${bad.join(",")}` });
  }

  return { ok: issues.length === 0, issues };
}
