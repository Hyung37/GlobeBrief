// 관심 국가·관심 종목(워치리스트) 규칙. 브라우저(시연 모드)와 서버(live, /api/me/watchlist)가 같이 쓴다.
// 뉴스 알림용 관심 대상(interests, 엔티티 기반)과는 별개다.
import { COUNTRY_BY_CODE } from "./countries";

export type WatchKind = "country" | "stock";

export interface Watchlist {
  countries: string[];
  stocks: string[];
}

export const MAX_WATCH: Record<WatchKind, number> = { country: 20, stock: 30 };

/** 한국 종목 "KOSPI:005930"·"KOSDAQ:247540", 미국 종목 "US:AAPL" (lib/quotes의 종목 id 형식). 지수·환율은 등록 대상이 아니다. */
const STOCK_ID = /^(?:(?:KOSPI|KOSDAQ):[0-9A-Z]{6}|US:[A-Z][A-Z0-9.]{0,9})$/;

/** 형식이 맞으면 정규화한 값, 아니면 null */
export function parseWatchTarget(kind: WatchKind, raw: string): string | null {
  if (kind === "country") {
    const code = raw.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(code) && COUNTRY_BY_CODE.has(code) ? code : null;
  }
  return STOCK_ID.test(raw) ? raw : null;
}

export type ToggleResult = { ok: true; list: string[] } | { ok: false; reason: "LIMIT" };

/** 등록(on)·해제. 이미 있으면 그대로, 한도에 닿으면 등록만 거절한다. */
export function toggleWatch(list: readonly string[], target: string, on: boolean, kind: WatchKind): ToggleResult {
  if (!on) return { ok: true, list: list.filter((x) => x !== target) };
  if (list.includes(target)) return { ok: true, list: [...list] };
  if (list.length >= MAX_WATCH[kind]) return { ok: false, reason: "LIMIT" };
  return { ok: true, list: [...list, target] };
}

/** 종목 id의 나라: "US:…"는 미국, 나머지(KOSPI·KOSDAQ)는 한국 */
export const stockCountry = (id: string): "KR" | "US" => (id.startsWith("US:") ? "US" : "KR");
