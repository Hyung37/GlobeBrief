import type { Watchlist, WatchKind } from "../watchlist";
import type {
  ArticleCard,
  ArticleDetail,
  Bar,
  AnalysisFilter,
  Category,
  PredictionView,
  Country,
  Entity,
  FeedItem,
  Instrument,
  Interest,
  NotificationItem,
  Preferences,
  ServiceStatus,
} from "../contracts/domain";
import type { EntityType } from "../contracts/ai";

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}

export type HistoryRange = "1m" | "3m" | "1y";

/** Public, read-only data. Reads never trigger ingestion or LLM calls (TRD §3). */
export interface PublicRepository {
  listCountries(q?: string): Promise<Country[]>;
  /** q: 검색어(정리된 것, lib/news-search.ts) — 제목(원문·번역)·본문에 들어 있는 기사만 */
  /** analysis: AI 분석 상태로 거르기 (ready = 분석 완료, pending = 분석 대기, 없으면 전체) */
  listNews(p: { country?: string; category?: Category; q?: string; analysis?: AnalysisFilter; cursor?: string | null; limit: number }): Promise<Page<ArticleCard>>;
  getArticle(id: string): Promise<ArticleDetail | null>;
  searchEntities(q: string, type?: EntityType): Promise<Entity[]>;
  listMarkets(country: string): Promise<Instrument[]>;
  getHistory(id: string, range: HistoryRange): Promise<{ instrument: Instrument; bars: Bar[] } | null>;
  getStatus(): Promise<ServiceStatus>;
  /** 장 전 AI 예측 (2026-12-01): since(YYYY-MM-DD) 이후 대상 날짜, 장 시작 전에 저장된 것만, 최근 날짜부터 */
  listPredictions(p: { since: string }): Promise<PredictionView[]>;
}

/**
 * Per-user data. The live implementation is constructed with the caller's verified session;
 * user ids never come from the request body (TRD §6.2).
 */
export interface PersonalRepository {
  listInterests(): Promise<Interest[]>;
  createInterest(b: { entity_id: string; include_indirect: boolean; high_importance_only: boolean; notifications_enabled: boolean }): Promise<
    { ok: true; interest: Interest; created: boolean } | { ok: false; code: "ENTITY_NOT_FOUND" | "LIMIT_REACHED" }
  >;
  updateInterest(id: string, patch: Partial<Pick<Interest, "include_indirect" | "high_importance_only" | "notifications_enabled">>): Promise<Interest | null>;
  deleteInterest(id: string): Promise<void>;
  listFeed(p: { entity_id?: string; cursor?: string | null; limit: number }): Promise<Page<FeedItem>>;
  listNotifications(p: { unread?: boolean; cursor?: string | null; limit: number }): Promise<Page<NotificationItem> & { unread_count: number }>;
  /** false when the id is unknown or not the caller's. */
  markRead(id: string): Promise<boolean>;
  markAllRead(): Promise<number>;
  getPreferences(): Promise<Preferences>;
  updatePreferences(p: Partial<Preferences>): Promise<Preferences>;
  /** 관심 국가·관심 종목 (lib/watchlist.ts). `target`은 parseWatchTarget을 통과한 값이어야 한다. */
  listWatchlist(): Promise<Watchlist>;
  setWatch(kind: WatchKind, target: string, on: boolean): Promise<{ ok: true; watchlist: Watchlist } | { ok: false; reason: "LIMIT" }>;
}
