import { z } from "zod";
import type {
  AnalysisBasis,
  CountryRole,
  EntityRole,
  EntityType,
  Evidence,
  Importance,
  Lang,
  MatchType,
  Relevance,
} from "./ai";

export type DataMode = "demo" | "live";
export type Localized = { ko: string; en: string };

export const CATEGORIES = ["economy", "politics", "technology", "society"] as const;
export type Category = (typeof CATEGORIES)[number];

export type AnalysisStatus = "ready" | "pending" | "failed" | "disabled";
/** 뉴스 목록 거르기 (2026-11-30): 분석 완료 / 분석 대기. 실패·중지는 "전체"에서만 */
export const ANALYSIS_FILTERS = ["ready", "pending"] as const satisfies readonly AnalysisStatus[];
export type AnalysisFilter = (typeof ANALYSIS_FILTERS)[number];
export const isAnalysisFilter = (v: unknown): v is AnalysisFilter => (ANALYSIS_FILTERS as readonly unknown[]).includes(v);

export interface Country {
  code: string;
  name_ko: string;
  name_en: string;
  centroid: [number, number];
  news_supported: boolean;
  market_supported: boolean;
}

export interface Entity {
  id: string;
  type: EntityType;
  name: Localized;
  country_code: string | null;
  aliases: string[];
  /** Selectable as an interest. Disambiguation-only entities (e.g. 삼성그룹) are false. */
  followable: boolean;
}

export interface ArticleCard {
  id: string;
  url: string;
  source: string;
  source_country: string | null;
  original_language: Lang;
  category: Category | null;
  title: string;
  /** AI translated titles, keyed by language; absent when not analysed. */
  translated_title: Partial<Record<Lang, string>>;
  /** First AI summary point per language (one-line teaser). */
  summary: Partial<Record<Lang, string>>;
  /** Validated direct/indirect links (relevance high|medium), strongest first. */
  links: { entity: Entity; type: MatchType }[];
  /** Thumbnail the provider supplied (e.g. GDELT socialimage). Null → illustrated placeholder. */
  image_url: string | null;
  published_at: string | null;
  first_seen_at: string;
  analysis_basis: AnalysisBasis;
  analysis_status: AnalysisStatus;
  /** `provisional`: only the GDELT query country so far (source_query); replaced once analysis runs. */
  countries: { code: string; role: CountryRole; provisional?: boolean }[];
  is_synthetic: boolean;
}

export interface RelationView {
  id: string;
  relation_type: string;
  from: Localized;
  to: Localized;
  evidence_text: string;
  evidence_url: string | null;
  verified_at: string | null;
  synthetic: boolean;
}

export interface MatchView {
  entity: Entity;
  type: MatchType;
  relevance: Relevance;
  importance: Importance;
  explanation: Localized;
  evidence: Evidence[];
  relations: RelationView[];
  uncertainty: string | null;
}

export interface ArticleDetail extends ArticleCard {
  text: string | null;
  analysis: null | {
    id: string;
    model: string;
    prompt_version: string;
    analyzed_at: string;
    analyzed_range: { field: "title" | "text"; start: number; end: number; truncated: boolean };
    summaries: Partial<Record<Lang, { title: string; key_points: string[] }>>;
    translations: Partial<Record<Lang, { title: string; text: string | null; scope: "title" | "excerpt" | "full_text" }>>;
    entities: { entity: Entity; role: EntityRole; evidence: Evidence[] }[];
    countries: { code: string; role: CountryRole; evidence: Evidence[] }[];
    matches: MatchView[];
    cluster_id: string | null;
  };
  instrument_ids: string[];
}

export interface Interest {
  id: string;
  entity: Entity;
  include_indirect: boolean;
  high_importance_only: boolean;
  notifications_enabled: boolean;
  created_at: string;
}

export interface MatchedInterest {
  interest_id: string;
  entity: Entity;
  type: MatchType;
  relevance: Relevance;
  explanation: Localized;
}

export interface FeedItem {
  id: string;
  article: ArticleCard;
  matched: MatchedInterest[];
  created_at: string;
}

export interface NotificationItem {
  id: string;
  event_key: string;
  article: ArticleCard;
  /** Snapshot at creation time; `removed` marks interests deleted since. */
  matched: { entity: Entity; type: MatchType; removed: boolean }[];
  reason: Localized;
  read_at: string | null;
  created_at: string;
}

export interface Instrument {
  id: string;
  entity_id: string | null;
  country_code: string;
  exchange: string;
  symbol: string;
  name: Localized;
  /** e.g. “미국 시장 관련 ETF” – never rename an ETF to the index it tracks. */
  note: Localized | null;
  currency: string;
  instrument_type: "stock" | "etf" | "index";
  exchange_timezone: string;
  price_basis: "close_unadjusted" | "close_adjusted";
  provider: string;
  supported: boolean;
  is_synthetic: boolean;
  latest: { trading_date: string; close: number; fetched_at: string } | null;
}

export interface Bar {
  trading_date: string;
  close: number;
}

export interface Preferences {
  display_language: Lang;
  timezone: string;
}

export interface ServiceStatus {
  mode: DataMode;
  news_countries: string[];
  languages: Lang[];
  last_ingested_at: string | null;
  last_pipeline_status: string | null;
  ai: "provider" | "off" | "unknown";
  market_instruments: number;
}

// ---- API envelopes (TRD §9) ----
export interface ApiMeta {
  mode: DataMode;
  next_cursor: string | null;
  last_ingested_at: string | null;
  request_id: string;
}
export interface ApiOk<T> {
  data: T;
  meta: ApiMeta;
}
export interface ApiErr {
  error: { code: string; message: string; retryable: boolean };
  meta: { request_id: string; mode: DataMode };
}

// ---- Request bodies ----
export const CreateInterestBody = z.object({
  entity_id: z.string().min(1),
  include_indirect: z.boolean().default(true),
  high_importance_only: z.boolean().default(false),
  notifications_enabled: z.boolean().default(true),
});
export const PatchInterestBody = z
  .object({
    include_indirect: z.boolean(),
    high_importance_only: z.boolean(),
    notifications_enabled: z.boolean(),
  })
  .partial()
  .strict();
export const PatchPreferencesBody = z
  .object({ display_language: z.enum(["ko", "en"]), timezone: z.string().min(1).max(64) })
  .partial()
  .strict();

export const MAX_INTERESTS_PER_USER = 10;
export const PAGE_DEFAULT = 20;
export const PAGE_MAX = 50;
