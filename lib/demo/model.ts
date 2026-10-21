import type { Lang } from "../contracts/ai";
import type { ArticleCard, ArticleDetail, Country, Entity, RelationView } from "../contracts/domain";
import { analysisView } from "../repositories/views";
import { DEMO_ARTICLES, type DemoArticle } from "@/fixtures/demo/articles";
import { ENTITY_BY_ID, NEWS_COUNTRIES, RELATION_BY_ID } from "@/fixtures/demo/catalog";
import { DEMO_INSTRUMENTS } from "@/fixtures/demo/markets";
import { COUNTRY_LIST } from "../countries";

/**
 * Turns synthetic fixtures into API shapes. Shared by the server demo repository and the
 * browser-only demo personal store, so both see identical data. Times are relative to `now`
 * (rounded to the hour so server and browser agree within a page view).
 */

const HOUR = 3600_000;
/** Pending fixtures have no analysis yet; the source query's country is shown meanwhile. */
const PENDING_QUERY_COUNTRIES: Record<string, string[]> = { "demo-pending": ["US", "JP"], "demo-failed": ["KR"] };

export function demoNow(): number {
  return Math.floor(Date.now() / HOUR) * HOUR;
}

export function demoTimes(a: DemoArticle, now: number, releasedAt?: number) {
  const seen = releasedAt ?? now - a.hoursAgo * HOUR;
  return {
    first_seen_at: new Date(seen).toISOString(),
    published_at: a.publishedLagH == null ? null : new Date(seen - a.publishedLagH * HOUR).toISOString(),
  };
}

export function toCard(a: DemoArticle, now: number, releasedAt?: number): ArticleCard {
  const r = a.response;
  const translated: Partial<Record<Lang, string>> = {};
  for (const t of r?.translations ?? []) translated[t.language] = t.title;
  const summary: Partial<Record<Lang, string>> = {};
  for (const s of r?.summaries ?? []) if (s.key_points[0]) summary[s.language] = s.key_points[0];
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const links = (r?.matches ?? [])
    .filter((m) => (m.type === "direct" || m.type === "indirect") && m.relevance !== "low")
    .sort((x, y) => rank[x.relevance] - rank[y.relevance])
    .flatMap((m) => {
      const e = ENTITY_BY_ID.get(m.target_entity_id);
      return e ? [{ entity: e, type: m.type }] : [];
    });
  const countries = r
    ? r.countries.map((c) => ({ code: c.code, role: c.role }))
    : (PENDING_QUERY_COUNTRIES[a.id] ?? []).map((code) => ({ code, role: "participant" as const }));
  return {
    id: a.id,
    url: a.url,
    source: a.source,
    source_country: a.source_country,
    original_language: a.original_language,
    category: a.category,
    title: a.title,
    translated_title: translated,
    summary,
    links,
    image_url: null,
    ...demoTimes(a, now, releasedAt),
    analysis_basis: a.analysis_basis,
    analysis_status: a.analysis_status,
    countries,
    is_synthetic: true,
  };
}

function entity(id: string): Entity {
  const e = ENTITY_BY_ID.get(id);
  if (!e) throw new Error(`unknown demo entity ${id}`);
  return e;
}

function relationView(id: string): RelationView | undefined {
  const rel = RELATION_BY_ID.get(id);
  if (!rel) return undefined;
  return {
    id: rel.id,
    relation_type: rel.relation_type,
    from: entity(rel.from_entity_id).name,
    to: entity(rel.to_entity_id).name,
    evidence_text: rel.evidence_text,
    evidence_url: rel.evidence_url,
    verified_at: rel.verified_at,
    synthetic: rel.synthetic,
  };
}

export function toDetail(a: DemoArticle, now: number, releasedAt?: number): ArticleDetail {
  const card = toCard(a, now, releasedAt);
  const r = a.response;
  const analysis = r ? analysisView(`analysis-${a.id}`, card.first_seen_at, r, (id) => ENTITY_BY_ID.get(id), relationView) : null;
  const companyIds = new Set(
    (analysis?.matches ?? []).filter((m) => m.type === "direct" || m.type === "indirect").map((m) => m.entity.id),
  );
  const instrument_ids = DEMO_INSTRUMENTS.filter((i) => i.entity_id && companyIds.has(i.entity_id)).map((i) => i.id);
  return { ...card, text: a.text, instrument_ids, analysis };
}

export function demoCountries(): Country[] {
  const market = new Set(DEMO_INSTRUMENTS.map((i) => i.country_code));
  return COUNTRY_LIST.map((c) => ({
    ...c,
    news_supported: (NEWS_COUNTRIES as readonly string[]).includes(c.code),
    market_supported: market.has(c.code),
  }));
}

export const BASE_DEMO_ARTICLES = DEMO_ARTICLES.filter((a) => !a.incoming);
export const INCOMING_DEMO_ARTICLES = DEMO_ARTICLES.filter((a) => a.incoming);
