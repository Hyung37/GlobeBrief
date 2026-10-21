import type { AnalysisBasis, Lang } from "../../contracts/ai";
import type { Category } from "../../contracts/domain";

/** One article as discovered by a source, before normalisation. */
export interface RawArticle {
  url: string;
  title: string;
  /** Publisher-given time only. Never filled from crawl/seen time (TRD §5.1-3). */
  published_at: string | null;
  /** Source's own sighting time, kept for diagnostics. */
  seen_at: string | null;
  language: Lang;
  source: string;
  /** Publisher country (GDELT sourcecountry). Not the event country. */
  source_country: string | null;
  text: string | null;
  /** Provider-supplied thumbnail URL (stored as a link, never re-hosted). */
  image_url: string | null;
  basis: AnalysisBasis;
  /** Country the discovery query targeted; a provisional hint until analysis replaces it. */
  query_country: string | null;
  category: Category | null;
}

export interface FetchResult {
  articles: RawArticle[];
  /** True when a query hit the provider's result cap: some articles may be missing. */
  saturated: boolean;
  errors: string[];
}

export interface NewsProvider {
  name: string;
  fetch(window: { since: Date; until: Date }): Promise<FetchResult>;
}
