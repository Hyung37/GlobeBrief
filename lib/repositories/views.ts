import type { AnalyzeResponse } from "../contracts/ai";
import type { ArticleDetail, Entity, MatchView, RelationView } from "../contracts/domain";

/** Builds the detail-page analysis block from a validated AI response (demo and live share this). */
export function analysisView(
  analysisId: string,
  analyzedAt: string,
  r: AnalyzeResponse,
  getEntity: (id: string) => Entity | undefined,
  getRelation: (id: string) => RelationView | undefined,
): NonNullable<ArticleDetail["analysis"]> {
  const evById = new Map(r.evidence.map((e) => [e.id, e]));
  const evs = (refs: string[]) => refs.map((id) => evById.get(id)).filter((e) => e !== undefined);

  const matches: MatchView[] = [];
  for (const m of r.matches) {
    const entity = getEntity(m.target_entity_id);
    if (!entity) continue;
    matches.push({
      entity,
      type: m.type,
      relevance: m.relevance,
      importance: m.importance,
      explanation: m.explanation,
      evidence: evs(m.article_evidence_refs),
      uncertainty: m.uncertainty,
      relations: m.relation_ids.map(getRelation).filter((x) => x !== undefined),
    });
  }

  return {
    id: analysisId,
    model: r.model,
    prompt_version: r.prompt_version,
    analyzed_at: analyzedAt,
    analyzed_range: r.analyzed_range,
    summaries: Object.fromEntries(r.summaries.map((s) => [s.language, { title: s.title, key_points: s.key_points }])),
    translations: Object.fromEntries(r.translations.map((t) => [t.language, { title: t.title, text: t.text, scope: t.scope }])),
    entities: r.entities.flatMap((e) => {
      const entity = getEntity(e.entity_id);
      return entity ? [{ entity, role: e.role, evidence: evs(e.evidence_refs) }] : [];
    }),
    countries: r.countries.map((c) => ({ code: c.code, role: c.role, evidence: evs(c.evidence_refs) })),
    matches,
    cluster_id: null,
  };
}
