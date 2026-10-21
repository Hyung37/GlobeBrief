import type { Bar } from "../../contracts/domain";

/**
 * Alpha Vantage TIME_SERIES_DAILY (unadjusted daily closes). Free-tier limits and which
 * symbols/exchanges are covered must be confirmed per T00 (docs/DATA_SOURCES.md); this adapter
 * assumes nothing beyond the documented response shape.
 */
export async function fetchDailyCloses(providerSymbol: string, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<Bar[]> {
  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "TIME_SERIES_DAILY");
  url.searchParams.set("symbol", providerSymbol);
  url.searchParams.set("outputsize", "compact");
  url.searchParams.set("apikey", apiKey);
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`ALPHAVANTAGE_HTTP_${res.status}`);
  return parseDaily(await res.json());
}

export function parseDaily(body: unknown): Bar[] {
  const b = body as Record<string, unknown>;
  // Rate-limit / error responses come back as 200 with a message field.
  for (const k of ["Note", "Information", "Error Message"]) {
    if (typeof b?.[k] === "string") throw new Error(`ALPHAVANTAGE_${k.replace(" ", "_").toUpperCase()}: ${(b[k] as string).slice(0, 120)}`);
  }
  const series = b?.["Time Series (Daily)"] as Record<string, Record<string, string>> | undefined;
  if (!series) throw new Error("ALPHAVANTAGE_NO_SERIES");
  return Object.entries(series)
    .map(([trading_date, v]) => ({ trading_date, close: Number(v["4. close"]) }))
    .filter((x) => Number.isFinite(x.close) && x.close > 0) // never store 0 or NaN as a price
    .sort((a, z) => a.trading_date.localeCompare(z.trading_date));
}
