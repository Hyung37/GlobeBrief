import type { Instrument, ServiceStatus } from "../contracts/domain";
import { BASE_DEMO_ARTICLES, demoCountries, demoNow, toCard, toDetail } from "../demo/model";
import { DEMO_ARTICLE_BY_ID } from "@/fixtures/demo/articles";
import { ENTITIES, NEWS_COUNTRIES } from "@/fixtures/demo/catalog";
import { DEMO_INSTRUMENTS, demoBars } from "@/fixtures/demo/markets";
import { normalizeAlias } from "../pipeline/aliases";
import { searchCountries } from "../countries";
import { paginate } from "./cursor";
import type { HistoryRange, PublicRepository } from "./types";

const RANGE_DAYS: Record<HistoryRange, number> = { "1m": 22, "3m": 65, "1y": 260 };

function instrumentView(i: (typeof DEMO_INSTRUMENTS)[number], now: Date): Instrument {
  // Same series as the chart, so "latest close" always equals the last plotted point.
  const last = demoBars(i, now).at(-1);
  return {
    id: i.id,
    entity_id: i.entity_id,
    country_code: i.country_code,
    exchange: i.exchange,
    symbol: i.symbol,
    name: i.name,
    note: i.note,
    currency: i.currency,
    instrument_type: i.instrument_type,
    exchange_timezone: i.exchange_timezone,
    price_basis: i.price_basis,
    provider: i.provider,
    supported: i.supported,
    is_synthetic: i.is_synthetic,
    latest: last ? { ...last, fetched_at: now.toISOString() } : null,
  };
}

/** Demo mode: versioned synthetic fixtures, read-only. */
export const demoRepository: PublicRepository = {
  async listCountries(q) {
    const allowed = new Set(searchCountries(q ?? "").map((c) => c.code));
    return demoCountries().filter((c) => allowed.has(c.code));
  },

  async listNews({ country, category, cursor, limit }) {
    const now = demoNow();
    const cards = BASE_DEMO_ARTICLES.map((a) => toCard(a, now)).filter(
      (c) =>
        (!country || c.countries.some((x) => x.code === country && x.role !== "background")) &&
        (!category || c.category === category),
    );
    return paginate(cards, (c) => ({ t: c.published_at ?? c.first_seen_at, id: c.id }), cursor, limit);
  },

  async getArticle(id) {
    const a = DEMO_ARTICLE_BY_ID.get(id);
    return a ? toDetail(a, demoNow()) : null;
  },

  async searchEntities(q, type) {
    const s = normalizeAlias(q);
    return ENTITIES.filter(
      (e) =>
        e.followable &&
        (!type || e.type === type) &&
        (!s || [e.name.ko, e.name.en, ...e.aliases].some((n) => normalizeAlias(n).includes(s))),
    );
  },

  async listMarkets(country) {
    const now = new Date();
    return DEMO_INSTRUMENTS.filter((i) => i.country_code === country).map((i) => instrumentView(i, now));
  },

  async getHistory(id, range) {
    const i = DEMO_INSTRUMENTS.find((x) => x.id === id);
    if (!i) return null;
    const now = new Date();
    return { instrument: instrumentView(i, now), bars: demoBars(i, now).slice(-RANGE_DAYS[range]) };
  },

  async getStatus(): Promise<ServiceStatus> {
    return {
      mode: "demo",
      news_countries: [...NEWS_COUNTRIES],
      languages: ["ko", "en"],
      last_ingested_at: null,
      last_pipeline_status: null,
      ai: "unknown",
      market_instruments: DEMO_INSTRUMENTS.length,
    };
  },
};
