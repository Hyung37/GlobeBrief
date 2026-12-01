import type { ServiceStatus } from "../contracts/domain";
import { ENTITIES, NEWS_COUNTRIES } from "@/fixtures/demo/catalog";
import { normalizeAlias } from "../pipeline/aliases";
import { COUNTRY_LIST, searchCountries } from "../countries";
import type { PublicRepository } from "./types";

/**
 * Demo mode (실제 데이터 연결 전): 가상 기사·가상 관계·가상 시세를 화면에 내보내지 않는다.
 * 뉴스·기사·시장 이력은 비어 있고 화면은 "준비 중"을 보여준다. 관심 대상 카탈로그(실제 이름)만 제공한다.
 * fixtures/demo/articles·markets는 단위 테스트·파이프라인 시험 실행 전용이다.
 */
export const demoRepository: PublicRepository = {
  async listCountries(q) {
    const allowed = new Set(searchCountries(q ?? "").map((c) => c.code));
    return COUNTRY_LIST.filter((c) => allowed.has(c.code)).map((c) => ({
      ...c,
      news_supported: (NEWS_COUNTRIES as readonly string[]).includes(c.code),
      market_supported: false,
    }));
  },

  async listNews() {
    return { items: [], next_cursor: null };
  },

  async getArticle() {
    return null;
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

  async listMarkets() {
    return [];
  },

  async getHistory() {
    return null;
  },

  // 시연 모드에는 예측 기록이 없다 — 가짜 예측을 만들지 않는다
  async listPredictions() {
    return [];
  },

  async getStatus(): Promise<ServiceStatus> {
    return {
      mode: "demo",
      news_countries: [...NEWS_COUNTRIES],
      languages: ["ko", "en"],
      last_ingested_at: null,
      last_pipeline_status: null,
      ai: "unknown",
      market_instruments: 0,
    };
  },
};
