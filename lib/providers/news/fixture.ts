import { DEMO_ARTICLES } from "@/fixtures/demo/articles";
import type { NewsProvider } from "./types";

/** Offline provider over the synthetic demo articles, for dry-runs and tests only. */
export const fixtureNewsProvider: NewsProvider = {
  name: "fixture-synthetic",
  async fetch({ until }) {
    return {
      saturated: false,
      errors: [],
      articles: DEMO_ARTICLES.map((a) => ({
        url: a.url,
        title: a.title,
        published_at: a.publishedLagH == null ? null : new Date(until.getTime() - (a.hoursAgo + a.publishedLagH) * 3600_000).toISOString(),
        seen_at: new Date(until.getTime() - a.hoursAgo * 3600_000).toISOString(),
        language: a.original_language,
        source: a.source,
        source_country: a.source_country,
        text: a.text,
        image_url: null,
        basis: a.analysis_basis,
        query_country: null,
        category: a.category,
      })),
    };
  },
};
