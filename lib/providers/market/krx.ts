import type { Bar } from "../../contracts/domain";

/**
 * KRX Open API index daily quotes (KOSPI·KOSDAQ series). One request per trading date.
 * Requires an AUTH_KEY plus per-API approval on openapi.krx.co.kr; before approval the API
 * answers 401 "Unauthorized API Call". Shape verified 2026-11-04 (docs/DATA_SOURCES.md).
 *
 * provider_symbol format: "<endpoint>:<IDX_NM>", e.g. "kospi_dd_trd:코스피".
 */
const BASE = "https://data-dbg.krx.co.kr/svc/apis/idx/";
const ENDPOINTS = new Set(["kospi_dd_trd", "kosdaq_dd_trd", "krx_dd_trd"]);

export function parseKrxSymbol(providerSymbol: string): { endpoint: string; indexName: string } {
  const i = providerSymbol.indexOf(":");
  const endpoint = i > 0 ? providerSymbol.slice(0, i) : "";
  const indexName = i > 0 ? providerSymbol.slice(i + 1).trim() : "";
  if (!ENDPOINTS.has(endpoint) || !indexName) throw new Error("KRX_BAD_SYMBOL");
  return { endpoint, indexName };
}

/** One day's close for `indexName`, or null when KRX has no data for that date (holiday, not yet published). */
export function parseKrxIndexDaily(body: unknown, indexName: string): Bar | null {
  const b = body as Record<string, unknown> | null;
  if (b && String(b.respCode) === "401") throw new Error("KRX_UNAUTHORIZED");
  const rows = b?.OutBlock_1;
  if (!Array.isArray(rows)) throw new Error("KRX_BAD_RESPONSE");
  if (rows.length === 0) return null;
  const row = (rows as Record<string, string>[]).find((r) => r.IDX_NM === indexName);
  if (!row) throw new Error("KRX_INDEX_NOT_FOUND");
  const close = Number(String(row.CLSPRC_IDX ?? "").replace(/,/g, ""));
  const d = String(row.BAS_DD ?? "");
  if (!/^\d{8}$/.test(d) || !Number.isFinite(close) || close <= 0) return null; // never store 0 or NaN as a price
  return { trading_date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, close };
}

/**
 * Weekdays (YYYYMMDD) after `lastStored` (or the last `backfillDays` calendar days) up to `today`,
 * oldest first. Holidays are not known here; KRX simply returns no rows for them.
 */
export function krxDatesToFetch(lastStored: string | null, today: string, backfillDays: number): string[] {
  const day = 86_400_000;
  const end = Date.parse(`${today}T00:00:00Z`);
  const start = lastStored ? Date.parse(`${lastStored}T00:00:00Z`) + day : end - (backfillDays - 1) * day;
  const out: string[] = [];
  for (let t = start; t <= end; t += day) {
    const d = new Date(t);
    const wd = d.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    out.push(d.toISOString().slice(0, 10).replace(/-/g, ""));
  }
  return out;
}

export async function fetchKrxIndexCloses(
  providerSymbol: string,
  dates: string[],
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  spacingMs = 200,
): Promise<Bar[]> {
  const { endpoint, indexName } = parseKrxSymbol(providerSymbol);
  const bars: Bar[] = [];
  for (const [i, basDd] of dates.entries()) {
    if (i > 0 && spacingMs > 0) await new Promise((r) => setTimeout(r, spacingMs));
    const url = new URL(BASE + endpoint);
    url.searchParams.set("basDd", basDd);
    const res = await fetchImpl(url, { headers: { AUTH_KEY: apiKey }, signal: AbortSignal.timeout(30_000) });
    const body = await res.json().catch(() => null);
    if (res.status === 401 || String((body as Record<string, unknown> | null)?.respCode) === "401") throw new Error("KRX_UNAUTHORIZED");
    if (!res.ok) throw new Error(`KRX_HTTP_${res.status}`);
    const bar = parseKrxIndexDaily(body, indexName);
    if (bar) bars.push(bar);
  }
  return bars.sort((a, z) => a.trading_date.localeCompare(z.trading_date));
}
