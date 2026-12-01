import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AnalyzeResponse, type EntityType, type Lang } from "../contracts/ai";
import type {
  ArticleCard,
  ArticleDetail,
  AnalysisFilter,
  Category,
  PredictionView,
  Country,
  Entity,
  FeedItem,
  Instrument,
  Interest,
  MatchedInterest,
  NotificationItem,
  Preferences,
  RelationView,
} from "../contracts/domain";
import { MAX_INTERESTS_PER_USER } from "../contracts/domain";
import { normalizeAlias } from "../pipeline/aliases";
import { decodeCursor, encodeCursor } from "./cursor";
import { likePattern, NEWS_SEARCH_CANDIDATES, olderThan, pageSearchHits, type SearchHit } from "../news-search";
import type { HistoryRange, Page, PersonalRepository, PublicRepository } from "./types";
import { toggleWatch, type Watchlist, type WatchKind } from "../watchlist";
import { analysisView } from "./views";
import { memberDetail } from "../news/display";

/**
 * Live implementation over Supabase. Untested against a real project until T03/T04 smoke
 * tests run (see docs/STATUS.md). All reads go through RLS with the caller's session.
 */

interface EntityRow {
  id: string;
  type: EntityType;
  name_ko: string;
  name_en: string;
  country_code: string | null;
  followable: boolean;
  entity_aliases?: { alias: string }[];
}
interface ArticleRow {
  id: string;
  canonical_url: string;
  source: string;
  source_country: string | null;
  original_language: Lang;
  category: ArticleCard["category"];
  title: string;
  published_at: string | null;
  first_seen_at: string;
  analysis_basis: ArticleCard["analysis_basis"];
  analysis_status: ArticleCard["analysis_status"];
  text?: string | null;
  image_url: string | null;
  latest_analysis_id: string | null;
  article_countries?: { country_code: string; role: ArticleCard["countries"][number]["role"]; source?: string }[];
  article_localizations?: { language: Lang; translated_title: string; analysis_id: string; summary_json: { key_points?: string[] } }[];
}
interface InstrumentRow {
  id: string;
  entity_id: string | null;
  country_code: string;
  exchange: string;
  exchange_timezone: string;
  symbol: string;
  provider: string;
  name_ko: string;
  name_en: string;
  note_ko: string | null;
  note_en: string | null;
  currency: string;
  instrument_type: Instrument["instrument_type"];
  price_basis: Instrument["price_basis"];
  supported: boolean;
}

const ARTICLE_COLS =
  "id,canonical_url,source,source_country,original_language,category,title,published_at,first_seen_at,analysis_basis,analysis_status,image_url,latest_analysis_id,article_countries(country_code,role,source),article_localizations(language,translated_title,analysis_id,summary_json)";

function toEntity(r: EntityRow): Entity {
  return {
    id: r.id,
    type: r.type,
    name: { ko: r.name_ko, en: r.name_en },
    country_code: r.country_code,
    aliases: (r.entity_aliases ?? []).map((a) => a.alias),
    followable: r.followable,
  };
}

function toCard(r: ArticleRow, links: ArticleCard["links"] = []): ArticleCard {
  const translated: ArticleCard["translated_title"] = {};
  const summary: ArticleCard["summary"] = {};
  for (const l of r.article_localizations ?? []) {
    if (l.analysis_id !== r.latest_analysis_id) continue;
    translated[l.language] = l.translated_title;
    const first = l.summary_json?.key_points?.[0];
    if (first) summary[l.language] = first;
  }
  return {
    id: r.id,
    url: r.canonical_url,
    source: r.source,
    source_country: r.source_country,
    original_language: r.original_language,
    category: r.category,
    title: r.title,
    translated_title: translated,
    summary,
    links,
    image_url: r.image_url,
    published_at: r.published_at,
    first_seen_at: r.first_seen_at,
    analysis_basis: r.analysis_basis,
    analysis_status: r.analysis_status,
    countries: (r.article_countries ?? []).map((c) => ({ code: c.country_code, role: c.role, provisional: c.source === "source_query" })),
    is_synthetic: false,
  };
}

function toInstrument(r: InstrumentRow, latest: Instrument["latest"]): Instrument {
  return {
    id: r.id,
    entity_id: r.entity_id,
    country_code: r.country_code,
    exchange: r.exchange,
    symbol: r.symbol,
    name: { ko: r.name_ko, en: r.name_en },
    note: r.note_ko && r.note_en ? { ko: r.note_ko, en: r.note_en } : null,
    currency: r.currency,
    instrument_type: r.instrument_type,
    exchange_timezone: r.exchange_timezone,
    price_basis: r.price_basis,
    provider: r.provider,
    supported: r.supported,
    is_synthetic: false,
    latest,
  };
}

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(`DB_ERROR: ${res.error.message}`);
  return res.data as T;
}

const RANGE_DAYS: Record<HistoryRange, number> = { "1m": 31, "3m": 92, "1y": 366 };

async function entityMap(sb: SupabaseClient, ids: string[]): Promise<Map<string, Entity>> {
  if (ids.length === 0) return new Map();
  const rows = must<EntityRow[]>(
    await sb.from("entities").select("id,type,name_ko,name_en,country_code,followable,entity_aliases(alias)").in("id", ids),
  );
  return new Map(rows.map((r) => [r.id, toEntity(r)]));
}

/** Cards with their validated direct/indirect links (one extra query per page). */
async function toCards(sb: SupabaseClient, rows: ArticleRow[]): Promise<ArticleCard[]> {
  const analysisIds = rows.map((r) => r.latest_analysis_id).filter((x): x is string => !!x);
  const byAnalysis = new Map<string, ArticleCard["links"]>();
  if (analysisIds.length) {
    const matches = must<{ analysis_id: string; relation_type: "direct" | "indirect"; relevance: string; entities: EntityRow }[]>(
      (await sb
        .from("article_matches")
        .select("analysis_id,relation_type,relevance,entities(id,type,name_ko,name_en,country_code,followable)")
        .in("analysis_id", analysisIds)
        .in("relation_type", ["direct", "indirect"])
        .in("relevance", ["high", "medium"])
        .order("relevance")) as never,
    );
    for (const m of matches) {
      const list = byAnalysis.get(m.analysis_id) ?? [];
      list.push({ entity: toEntity(m.entities), type: m.relation_type });
      byAnalysis.set(m.analysis_id, list);
    }
  }
  return rows.map((r) => toCard(r, r.latest_analysis_id ? byAnalysis.get(r.latest_analysis_id) : []));
}

async function cardsByIds(sb: SupabaseClient, ids: string[]): Promise<Map<string, ArticleCard>> {
  if (ids.length === 0) return new Map();
  const rows = must<ArticleRow[]>(await sb.from("articles").select(ARTICLE_COLS).in("id", ids));
  return new Map((await toCards(sb, rows)).map((c) => [c.id, c]));
}

/**
 * 뉴스 검색 (2026-11-28): 검색어가 원문 제목·본문(저장된 요약문) 또는 AI 번역 제목에 들어 있는 기사.
 * 두 곳에서 최근 후보를 받아 합치고(lib/news-search.ts) 그 쪽의 카드만 만든다. 본문은 회원 세션으로만 읽히고 결과에는 넣지 않는다.
 */
async function searchNews(
  sb: SupabaseClient,
  p: { country?: string; category?: Category; analysis?: AnalysisFilter; query: string; after: { t: string; id: string } | null; limit: number },
): Promise<Page<ArticleCard>> {
  // 따옴표로 감싸 값 안의 점·공백이 검색 문법으로 읽히지 않게 (따옴표·쉼표·괄호는 cleanNewsQuery가 이미 뺐다)
  const pat = `"${likePattern(p.query)}"`;
  let a = sb
    .from("articles")
    .select(p.country ? "id,first_seen_at,filter:article_countries!inner(country_code,role)" : "id,first_seen_at")
    .or(`title.ilike.${pat},text.ilike.${pat}`)
    .order("first_seen_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(NEWS_SEARCH_CANDIDATES);
  // 쪽 위치(수집 시각, id)보다 오래된 것부터 후보를 받는다 — 두 번째 or는 검색어 or와 AND로 묶인다(PostgREST, 2026-11-29 확인)
  if (p.after) a = a.or(olderThan(p.after));
  if (p.category) a = a.eq("category", p.category);
  if (p.analysis) a = a.eq("analysis_status", p.analysis);
  if (p.country) a = a.eq("filter.country_code", p.country).neq("filter.role", "background");
  let b = sb
    .from("article_localizations")
    .select(
      p.country
        ? "article_id,article:articles!inner(id,first_seen_at,category,analysis_status,filter:article_countries!inner(country_code,role))"
        : "article_id,article:articles!inner(id,first_seen_at,category,analysis_status)",
    )
    .ilike("translated_title", likePattern(p.query))
    // 기사 수집 시각 최신순으로 후보를 받는다 (정렬이 없으면 아무 400개 — 실제로 가장 오래된 기사부터 왔다, 2026-11-29)
    .order("article(first_seen_at)", { ascending: false })
    .order("article(id)", { ascending: false })
    .limit(NEWS_SEARCH_CANDIDATES);
  if (p.after) b = b.or(olderThan(p.after), { referencedTable: "article" });
  if (p.category) b = b.eq("article.category", p.category);
  if (p.analysis) b = b.eq("article.analysis_status", p.analysis);
  if (p.country) b = b.eq("article.filter.country_code", p.country).neq("article.filter.role", "background");
  const [ra, rb] = await Promise.all([a, b]);
  const fromArticles = must<{ id: string; first_seen_at: string }[]>(ra as never).map((r): SearchHit => ({ id: r.id, first_seen_at: r.first_seen_at }));
  const fromTitles = must<{ article_id: string; article: { first_seen_at: string } | null }[]>(rb as never)
    .filter((r) => r.article)
    .map((r): SearchHit => ({ id: r.article_id, first_seen_at: r.article!.first_seen_at }));
  // 후보 상한을 다 채운 쪽은 더 오래된 기사가 남아 있을 수 있다 — 그쪽의 마지막 후보까지만 이번 쪽에 넣는다
  const capped = { a: ((ra as { data: unknown[] | null }).data?.length ?? 0) >= NEWS_SEARCH_CANDIDATES, b: ((rb as { data: unknown[] | null }).data?.length ?? 0) >= NEWS_SEARCH_CANDIDATES };
  const { ids, next } = pageSearchHits(fromArticles, fromTitles, p.after, p.limit, capped);
  const cards = await cardsByIds(sb, ids);
  return { items: ids.map((id) => cards.get(id)).filter((c): c is ArticleCard => !!c), next_cursor: next ? encodeCursor(next) : null };
}

export function supabasePublicRepository(sb: SupabaseClient): PublicRepository {
  return {
    async listCountries(q) {
      const rows = must<{ code: string; name_ko: string; name_en: string; centroid_lat: number; centroid_lng: number; news_supported: boolean }[]>(
        await sb.from("countries").select("*").order("name_en"),
      );
      const markets = new Set(
        must<{ country_code: string }[]>(await sb.from("instruments").select("country_code").eq("supported", true)).map((r) => r.country_code),
      );
      const s = (q ?? "").trim().toLowerCase();
      return rows
        .filter((r) => !s || r.code.toLowerCase() === s || r.name_ko.includes(q!.trim()) || r.name_en.toLowerCase().includes(s))
        .map<Country>((r) => ({
          code: r.code,
          name_ko: r.name_ko,
          name_en: r.name_en,
          centroid: [r.centroid_lat, r.centroid_lng],
          news_supported: r.news_supported,
          market_supported: markets.has(r.code),
        }));
    },

    async listNews({ country, category, q: query, analysis, cursor, limit }) {
      const after = decodeCursor(cursor);
      if (query) return searchNews(sb, { country, category, analysis, query, after, limit });
      // Sort key: first_seen_at (always present). published_at may be null and is shown separately.
      let q = sb
        .from("articles")
        .select(country ? `${ARTICLE_COLS},filter:article_countries!inner(country_code,role)` : ARTICLE_COLS)
        .order("first_seen_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit + 1);
      if (country) q = q.eq("filter.country_code", country).neq("filter.role", "background");
      if (category) q = q.eq("category", category);
      if (analysis) q = q.eq("analysis_status", analysis);
      if (after) q = q.or(`first_seen_at.lt.${after.t},and(first_seen_at.eq.${after.t},id.lt.${after.id})`);
      const rows = must<ArticleRow[]>((await q) as never);
      const items = await toCards(sb, rows.slice(0, limit));
      const last = items[items.length - 1];
      return { items, next_cursor: rows.length > limit && last ? encodeCursor({ t: last.first_seen_at, id: last.id }) : null };
    },

    async getArticle(id) {
      const row = must<ArticleRow | null>(
        // 본문(피드 요약문)은 회원에게만 — 이 저장소는 requireMember 뒤에만 만들어지고 DB도 회원만 읽게 한다 (20261118140000_member_approval.sql)
        await sb.from("articles").select(`${ARTICLE_COLS},text`).eq("id", id).maybeSingle(),
      );
      if (!row) return null;
      const [card] = await toCards(sb, [row]);
      let analysis: ArticleDetail["analysis"] = null;
      let instrument_ids: string[] = [];
      if (row.latest_analysis_id) {
        const run = must<{ id: string; created_at: string; result_json: unknown } | null>(
          await sb.from("analysis_runs").select("id,created_at,result_json").eq("id", row.latest_analysis_id).maybeSingle(),
        );
        const parsed = run ? AnalyzeResponse.safeParse(run.result_json) : null;
        if (run && parsed?.success) {
          const r = parsed.data;
          const ents = await entityMap(sb, [...new Set([...r.matches.map((m) => m.target_entity_id), ...r.entities.map((e) => e.entity_id)])]);
          const relIds = [...new Set(r.matches.flatMap((m) => m.relation_ids))];
          const rels = relIds.length
            ? must<{ id: string; relation_type: string; from_entity_id: string; to_entity_id: string; evidence_text: string; evidence_url: string | null; verified_at: string | null }[]>(
                await sb.from("entity_relations").select("*").in("id", relIds),
              )
            : [];
          const relEnts = await entityMap(sb, rels.flatMap((x) => [x.from_entity_id, x.to_entity_id]));
          const relMap = new Map<string, RelationView>(
            rels.map((x) => [
              x.id,
              {
                id: x.id,
                relation_type: x.relation_type,
                from: relEnts.get(x.from_entity_id)?.name ?? { ko: x.from_entity_id, en: x.from_entity_id },
                to: relEnts.get(x.to_entity_id)?.name ?? { ko: x.to_entity_id, en: x.to_entity_id },
                evidence_text: x.evidence_text,
                evidence_url: x.evidence_url,
                verified_at: x.verified_at,
                synthetic: false,
              },
            ]),
          );
          analysis = analysisView(run.id, run.created_at, r, (eid) => ents.get(eid), (rid) => relMap.get(rid));
          const linked = analysis.matches.filter((m) => m.type === "direct" || m.type === "indirect").map((m) => m.entity.id);
          if (linked.length) {
            instrument_ids = must<{ id: string }[]>(
              await sb.from("instruments").select("id").in("entity_id", linked).eq("supported", true),
            ).map((x) => x.id);
          }
        }
      }
      return memberDetail({ ...card, text: row.text ?? null, analysis, instrument_ids });
    },

    async searchEntities(q, type) {
      let query = sb
        .from("entities")
        .select("id,type,name_ko,name_en,country_code,followable,entity_aliases(alias,normalized_alias)")
        .eq("active", true)
        .eq("followable", true)
        .limit(50);
      if (type) query = query.eq("type", type);
      const rows = must<EntityRow[]>((await query) as never);
      const s = normalizeAlias(q);
      return rows
        .map(toEntity)
        .filter((e) => !s || [e.name.ko, e.name.en, ...e.aliases].some((n) => normalizeAlias(n).includes(s)));
    },

    async listMarkets(country) {
      const rows = must<InstrumentRow[]>(await sb.from("instruments").select("*").eq("country_code", country).eq("supported", true));
      return Promise.all(
        rows.map(async (r) => {
          const bar = must<{ trading_date: string; close: number; fetched_at: string } | null>(
            await sb
              .from("market_bars")
              .select("trading_date,close,fetched_at")
              .eq("instrument_id", r.id)
              .eq("price_basis", r.price_basis)
              .order("trading_date", { ascending: false })
              .limit(1)
              .maybeSingle(),
          );
          return toInstrument(r, bar ? { ...bar, close: Number(bar.close) } : null);
        }),
      );
    },

    async getHistory(id, range) {
      const r = must<InstrumentRow | null>(await sb.from("instruments").select("*").eq("id", id).maybeSingle());
      if (!r) return null;
      const since = new Date(Date.now() - RANGE_DAYS[range] * 86_400_000).toISOString().slice(0, 10);
      const bars = must<{ trading_date: string; close: number; fetched_at: string }[]>(
        await sb
          .from("market_bars")
          .select("trading_date,close,fetched_at")
          .eq("instrument_id", id)
          .eq("price_basis", r.price_basis)
          .gte("trading_date", since)
          .order("trading_date"),
      );
      const last = bars[bars.length - 1];
      return {
        instrument: toInstrument(r, last ? { ...last, close: Number(last.close) } : null),
        bars: bars.map((b) => ({ trading_date: b.trading_date, close: Number(b.close) })),
      };
    },

    async listPredictions({ since }) {
      type Row = Omit<PredictionView, "instrument_name" | "evidence" | "prob_up"> & { prob_up: number | string; evidence_article_ids: string[] | null };
      // 장 시작 전에 저장된(유효한) 예측만 — 늦게 저장된 것은 사후에 끼워 맞춘 것처럼 보일 수 있어 화면·집계에서 뺀다
      const rows = must<Row[]>(
        await sb
          .from("predictions")
          .select("id,instrument_id,market,target_date,prob_up,direction,rationale,evidence_article_ids,created_at,market_open_at,score_status,actual_direction,hit")
          .eq("before_open", true)
          .gte("target_date", since)
          .order("target_date", { ascending: false })
          .limit(200),
      );
      if (!rows.length) return [];
      const articleIds = [...new Set(rows.flatMap((r) => r.evidence_article_ids ?? []))];
      const [insts, arts] = await Promise.all([
        sb.from("instruments").select("id,name_ko,name_en").in("id", [...new Set(rows.map((r) => r.instrument_id))]),
        articleIds.length
          ? sb.from("articles").select("id,title,article_localizations(language,translated_title)").in("id", articleIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      const names = new Map(must<{ id: string; name_ko: string; name_en: string }[]>(insts as never).map((i) => [i.id, { ko: i.name_ko, en: i.name_en }]));
      // 회원이 읽을 수 없는 기사(숨김 등)는 DB가 주지 않으므로 목록에서 저절로 빠진다
      const titles = new Map(
        must<{ id: string; title: string; article_localizations: { language: string; translated_title: string | null }[] | null }[]>(arts as never).map((a) => {
          const ko = a.article_localizations?.find((l) => l.language === "ko")?.translated_title;
          return [a.id, { ko: ko || a.title, en: a.title }];
        }),
      );
      return rows.map((r) => ({
        id: r.id,
        instrument_id: r.instrument_id,
        instrument_name: names.get(r.instrument_id) ?? { ko: r.instrument_id, en: r.instrument_id },
        market: r.market,
        target_date: r.target_date,
        prob_up: Number(r.prob_up),
        direction: r.direction,
        rationale: { ko: r.rationale?.ko ?? "", en: r.rationale?.en ?? "" },
        created_at: r.created_at,
        market_open_at: r.market_open_at,
        score_status: r.score_status,
        actual_direction: r.actual_direction,
        hit: r.hit,
        evidence: (r.evidence_article_ids ?? []).filter((id) => titles.has(id)).map((id) => ({ id, title: titles.get(id)! })),
      }));
    },

    async getStatus() {
      const countries = must<{ code: string }[]>(await sb.from("countries").select("code").eq("news_supported", true));
      const last = must<{ first_seen_at: string } | null>(
        await sb.from("articles").select("first_seen_at").order("first_seen_at", { ascending: false }).limit(1).maybeSingle(),
      );
      const inst = await sb.from("instruments").select("id", { count: "exact", head: true }).eq("supported", true);
      return {
        mode: "live",
        news_countries: countries.map((c) => c.code),
        languages: ["ko", "en"],
        last_ingested_at: last?.first_seen_at ?? null,
        last_pipeline_status: null,
        ai: "unknown",
        market_instruments: inst.count ?? 0,
      };
    },
  };
}

// ───────────────────────── Personal ─────────────────────────

interface InterestRow {
  id: string;
  entity_id: string;
  include_indirect: boolean;
  high_importance_only: boolean;
  notifications_enabled: boolean;
  created_at: string;
  entities: EntityRow;
}
const INTEREST_COLS =
  "id,entity_id,include_indirect,high_importance_only,notifications_enabled,created_at,entities(id,type,name_ko,name_en,country_code,followable,entity_aliases(alias))";

const toInterest = (r: InterestRow): Interest => ({
  id: r.id,
  entity: toEntity(r.entities),
  include_indirect: r.include_indirect,
  high_importance_only: r.high_importance_only,
  notifications_enabled: r.notifications_enabled,
  created_at: r.created_at,
});

/** `userId` must come from the session (requireMember in lib/api/http.ts); RLS enforces the same boundary in the DB. */
export function supabasePersonalRepository(sb: SupabaseClient, userId: string): PersonalRepository {
  async function watchlist(): Promise<Watchlist> {
    const rows = must<{ kind: WatchKind; target: string }[]>(
      await sb.from("watchlist_items").select("kind,target").eq("user_id", userId).order("created_at"),
    );
    return { countries: rows.filter((r) => r.kind === "country").map((r) => r.target), stocks: rows.filter((r) => r.kind === "stock").map((r) => r.target) };
  }
  async function interests(): Promise<Interest[]> {
    const rows = must<InterestRow[]>(
      (await sb.from("interests").select(INTEREST_COLS).eq("user_id", userId).order("created_at")) as never,
    );
    return rows.map(toInterest);
  }

  async function matchesFor(analysisIds: string[]) {
    if (!analysisIds.length) return [];
    return must<{ analysis_id: string; target_entity_id: string; relation_type: MatchedInterest["type"]; relevance: MatchedInterest["relevance"]; explanation: MatchedInterest["explanation"] }[]>(
      await sb.from("article_matches").select("analysis_id,target_entity_id,relation_type,relevance,explanation").in("analysis_id", analysisIds),
    );
  }

  return {
    listInterests: interests,

    async createInterest(b) {
      const ent = must<{ id: string } | null>(
        await sb.from("entities").select("id").eq("id", b.entity_id).eq("active", true).eq("followable", true).maybeSingle(),
      );
      if (!ent) return { ok: false, code: "ENTITY_NOT_FOUND" };
      const existing = must<InterestRow | null>(
        (await sb.from("interests").select(INTEREST_COLS).eq("user_id", userId).eq("entity_id", b.entity_id).maybeSingle()) as never,
      );
      if (existing) return { ok: true, interest: toInterest(existing), created: false };
      const count = (await sb.from("interests").select("id", { count: "exact", head: true }).eq("user_id", userId)).count ?? 0;
      if (count >= MAX_INTERESTS_PER_USER) return { ok: false, code: "LIMIT_REACHED" };
      const res = await sb.from("interests").insert({ user_id: userId, ...b }).select(INTEREST_COLS).single();
      if (res.error?.message.includes("INTEREST_LIMIT_REACHED")) return { ok: false, code: "LIMIT_REACHED" };
      return { ok: true, interest: toInterest(must(res as never)), created: true };
    },

    async updateInterest(id, patch) {
      const res = await sb.from("interests").update(patch).eq("id", id).eq("user_id", userId).select(INTEREST_COLS).maybeSingle();
      const row = must<InterestRow | null>(res as never);
      return row ? toInterest(row) : null;
    },

    async deleteInterest(id) {
      must(await sb.from("interests").delete().eq("id", id).eq("user_id", userId));
    },

    async listFeed({ entity_id, cursor, limit }) {
      const after = decodeCursor(cursor);
      const rows = must<{ id: string; article_id: string; matched_interest_ids: string[]; analysis_id: string; created_at: string }[]>(
        await sb.rpc("my_feed", {
          p_entity_id: entity_id ?? null,
          p_before_t: after?.t ?? null,
          p_before_id: after?.id ?? null,
          p_limit: limit + 1,
        }),
      );
      const page = rows.slice(0, limit);
      const [cards, mine, matches] = await Promise.all([
        cardsByIds(sb, page.map((r) => r.article_id)),
        interests(),
        matchesFor([...new Set(page.map((r) => r.analysis_id))]),
      ]);
      const byId = new Map(mine.map((i) => [i.id, i]));
      const items: FeedItem[] = page.flatMap((r) => {
        const article = cards.get(r.article_id);
        if (!article) return [];
        const matched = r.matched_interest_ids.flatMap<MatchedInterest>((iid) => {
          const i = byId.get(iid);
          const m = i && matches.find((x) => x.analysis_id === r.analysis_id && x.target_entity_id === i.entity.id);
          return i && m ? [{ interest_id: iid, entity: i.entity, type: m.relation_type, relevance: m.relevance, explanation: m.explanation }] : [];
        });
        return [{ id: r.id, article, matched, created_at: r.created_at }];
      });
      const last = page[page.length - 1];
      return { items, next_cursor: rows.length > limit && last ? encodeCursor({ t: last.created_at, id: last.id }) : null };
    },

    async listNotifications({ unread, cursor, limit }) {
      const after = decodeCursor(cursor);
      let q = sb
        .from("notifications")
        .select("id,event_key,article_id,matched_interest_ids,reason_snapshot,read_at,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit + 1);
      if (unread) q = q.is("read_at", null);
      if (after) q = q.or(`created_at.lt.${after.t},and(created_at.eq.${after.t},id.lt.${after.id})`);
      const rows = must<{ id: string; event_key: string; article_id: string; matched_interest_ids: string[]; reason_snapshot: { ko: string; en: string; entities?: { interest_id: string; entity_id: string; type: MatchedInterest["type"] }[] }; read_at: string | null; created_at: string }[]>(
        (await q) as never,
      );
      const unreadCount = (await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null)).count ?? 0;
      const page = rows.slice(0, limit);
      const [cards, mine] = await Promise.all([cardsByIds(sb, page.map((r) => r.article_id)), interests()]);
      const current = new Set(mine.map((i) => i.id));
      const ents = await entityMap(sb, [...new Set(page.flatMap((r) => (r.reason_snapshot.entities ?? []).map((e) => e.entity_id)))]);
      const items: NotificationItem[] = page.flatMap((r) => {
        const article = cards.get(r.article_id);
        if (!article) return [];
        return [
          {
            id: r.id,
            event_key: r.event_key,
            article,
            matched: (r.reason_snapshot.entities ?? []).flatMap((e) => {
              const entity = ents.get(e.entity_id);
              return entity ? [{ entity, type: e.type, removed: !current.has(e.interest_id) }] : [];
            }),
            reason: { ko: r.reason_snapshot.ko, en: r.reason_snapshot.en },
            read_at: r.read_at,
            created_at: r.created_at,
          },
        ];
      });
      const last = page[page.length - 1];
      return {
        items,
        unread_count: unreadCount,
        next_cursor: rows.length > limit && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async markRead(id) {
      // Idempotent: an already-read notification still counts as found.
      const row = must<{ id: string } | null>(
        await sb.from("notifications").select("id").eq("id", id).eq("user_id", userId).maybeSingle(),
      );
      if (!row) return false;
      must(await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null));
      return true;
    },

    async markAllRead() {
      const res = await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null).select("id");
      return must<{ id: string }[]>(res).length;
    },

    async getPreferences() {
      const row = must<Preferences | null>(
        await sb.from("profiles").select("display_language,timezone").eq("user_id", userId).maybeSingle(),
      );
      return row ?? { display_language: "ko", timezone: "Asia/Seoul" };
    },

    async updatePreferences(p) {
      return must<Preferences>(
        await sb.from("profiles").update(p).eq("user_id", userId).select("display_language,timezone").single(),
      );
    },

    listWatchlist: watchlist,

    async setWatch(kind, target, on) {
      const cur = await watchlist();
      const res = toggleWatch(kind === "country" ? cur.countries : cur.stocks, target, on, kind);
      if (!res.ok) return res;
      if (on) {
        must(await sb.from("watchlist_items").upsert({ user_id: userId, kind, target }, { onConflict: "user_id,kind,target", ignoreDuplicates: true }));
      } else {
        must(await sb.from("watchlist_items").delete().eq("user_id", userId).eq("kind", kind).eq("target", target));
      }
      return { ok: true, watchlist: await watchlist() };
    },
  };
}
