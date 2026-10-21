import { z } from "zod";

/** Mirrors docs/contracts/ai-analyze-article.md and services/ai/app/schemas.py. */

export const Lang = z.enum(["ko", "en"]);
export type Lang = z.infer<typeof Lang>;

export const AnalysisBasis = z.enum(["full_text", "excerpt", "title_only"]);
export type AnalysisBasis = z.infer<typeof AnalysisBasis>;

export const EntityType = z.enum(["country", "company", "industry", "event", "instrument"]);
export type EntityType = z.infer<typeof EntityType>;

export const MatchType = z.enum(["direct", "indirect", "none", "insufficient"]);
export type MatchType = z.infer<typeof MatchType>;

export const Relevance = z.enum(["high", "medium", "low"]);
export type Relevance = z.infer<typeof Relevance>;

export const Importance = z.enum(["high", "normal"]);
export type Importance = z.infer<typeof Importance>;

export const CountryRole = z.enum(["occurrence", "participant", "background"]);
export type CountryRole = z.infer<typeof CountryRole>;

export const EntityRole = z.enum(["subject", "object", "participant", "background"]);
export type EntityRole = z.infer<typeof EntityRole>;

export const CandidateEntity = z.object({
  id: z.string(),
  type: EntityType,
  name: z.string(),
  aliases: z.array(z.string()),
  country_code: z.string().length(2).nullable().optional(),
});
export type CandidateEntity = z.infer<typeof CandidateEntity>;

export const ApprovedRelation = z.object({
  id: z.string(),
  from_entity_id: z.string(),
  to_entity_id: z.string(),
  relation_type: z.string(),
  scope: z.record(z.string(), z.unknown()),
  evidence_text: z.string(),
  valid_from: z.string().nullable(),
  valid_to: z.string().nullable(),
});
export type ApprovedRelation = z.infer<typeof ApprovedRelation>;

export const AnalyzeRequest = z.object({
  request_id: z.string().min(1).max(100),
  article: z.object({
    id: z.string(),
    language: Lang,
    title: z.string().min(1).max(500),
    text: z.string().nullable(),
    analysis_basis: AnalysisBasis,
    published_at: z.string().nullable(),
  }),
  target_languages: z.array(Lang).min(1).max(2),
  candidate_entities: z.array(CandidateEntity).max(20),
  approved_relations: z.array(ApprovedRelation).max(50),
  prompt_version: z.string(),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;

export const Evidence = z.object({
  id: z.string(),
  field: z.enum(["title", "text"]),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  quote: z.string(),
});
export type Evidence = z.infer<typeof Evidence>;

export const AiMatch = z.object({
  target_entity_id: z.string(),
  type: MatchType,
  relevance: Relevance,
  importance: Importance,
  explanation: z.object({ ko: z.string(), en: z.string() }),
  article_evidence_refs: z.array(z.string()),
  relation_ids: z.array(z.string()),
  uncertainty: z.string().nullable(),
});
export type AiMatch = z.infer<typeof AiMatch>;

export const AnalyzeResponse = z.object({
  request_id: z.string(),
  article_id: z.string(),
  analysis_basis: AnalysisBasis,
  analyzed_range: z.object({
    field: z.enum(["title", "text"]),
    start: z.number().int(),
    end: z.number().int(),
    truncated: z.boolean(),
  }),
  evidence: z.array(Evidence),
  summaries: z.array(
    z.object({ language: Lang, title: z.string(), key_points: z.array(z.string()), evidence_refs: z.array(z.string()) }),
  ),
  translations: z.array(
    z.object({
      language: Lang,
      title: z.string(),
      text: z.string().nullable(),
      scope: z.enum(["title", "excerpt", "full_text"]),
      omitted: z.boolean(),
    }),
  ),
  countries: z.array(z.object({ code: z.string(), role: CountryRole, evidence_refs: z.array(z.string()) })),
  entities: z.array(z.object({ entity_id: z.string(), role: EntityRole, evidence_refs: z.array(z.string()) })),
  matches: z.array(AiMatch),
  event: z
    .object({
      type: z.string().nullable(),
      actors: z.array(z.string()),
      targets: z.array(z.string()),
      occurred_at: z.string().nullable(),
      new_facts: z.array(z.string()),
    })
    .nullable(),
  usage: z.object({ input_tokens: z.number().int(), output_tokens: z.number().int(), estimated: z.boolean() }),
  model: z.string(),
  prompt_version: z.string(),
  validation: z.object({
    status: z.enum(["passed", "failed"]),
    issues: z.array(z.object({ code: z.string(), detail: z.string() })),
  }),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponse>;
