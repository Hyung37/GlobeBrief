/**
 * Daily market refresh (TRD §3: separate from the 15-minute news schedule; daily closes only).
 *
 *   npm run markets:refresh -- --dry-run   # fetch a few recent closes per seeded target; no DB writes
 *   npm run markets:refresh                # live: upsert market_bars for supported instruments
 *
 * Providers: alphavantage (SPY·QQQ, ALPHA_VANTAGE_API_KEY) and krx (KOSPI·KOSDAQ, KRX_API_KEY).
 * Env: ALPHA_VANTAGE_API_KEY, KRX_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * On provider failure existing bars are kept untouched (never zero or fake values).
 */
import { createClient } from "@supabase/supabase-js";
import type { Bar } from "../lib/contracts/domain";
import { fetchDailyCloses } from "../lib/providers/market/alphavantage";
import { fetchKrxIndexCloses, krxDatesToFetch } from "../lib/providers/market/krx";

const DRY = process.argv.includes("--dry-run");
const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Target = { id: string; provider: string; provider_symbol: string; price_basis: string };

/** Seeded targets (see scripts/build-seed.ts). Used for dry-run without a DB. */
const SEED_TARGETS: Target[] = [
  { id: "inst-kospi", provider: "krx", provider_symbol: "kospi_dd_trd:코스피", price_basis: "close_unadjusted" },
  { id: "inst-kosdaq", provider: "krx", provider_symbol: "kosdaq_dd_trd:코스닥", price_basis: "close_unadjusted" },
  { id: "inst-spy", provider: "alphavantage", provider_symbol: "SPY", price_basis: "close_unadjusted" },
  { id: "inst-qqq", provider: "alphavantage", provider_symbol: "QQQ", price_basis: "close_unadjusted" },
];
const KRX_BACKFILL_DAYS = 150; // ~100 trading days, like Alpha Vantage "compact"
const KRX_DRY_DAYS = 7;

/** Today's date at the exchange (KRX publishes by Korean date). */
const todayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

async function fetchBars(t: Target, lastStored: string | null): Promise<Bar[]> {
  if (t.price_basis !== "close_unadjusted") throw new Error("instrument basis mismatch (providers return unadjusted closes)");
  if (t.provider === "alphavantage") {
    const key = process.env.ALPHA_VANTAGE_API_KEY;
    if (!key) throw new Error("missing ALPHA_VANTAGE_API_KEY");
    return fetchDailyCloses(t.provider_symbol, key);
  }
  if (t.provider === "krx") {
    const key = process.env.KRX_API_KEY;
    if (!key) throw new Error("missing KRX_API_KEY");
    const dates = DRY ? krxDatesToFetch(null, todayIn("Asia/Seoul"), KRX_DRY_DAYS) : krxDatesToFetch(lastStored, todayIn("Asia/Seoul"), KRX_BACKFILL_DAYS);
    return fetchKrxIndexCloses(t.provider_symbol, dates, key);
  }
  throw new Error(`unsupported provider ${t.provider}`);
}

async function main() {
  if (DRY) {
    log("dry_run_targets", { targets: SEED_TARGETS.map((t) => t.id) });
    let lastAv = false;
    for (const t of SEED_TARGETS) {
      if (t.provider === "alphavantage" && lastAv) await sleep(15_000); // free-tier friendly spacing
      lastAv = t.provider === "alphavantage";
      try {
        const bars = await fetchBars(t, null);
        log("dry_run_fetched", { instrument: t.id, bars: bars.length, first: bars[0], last: bars.at(-1) });
      } catch (e) {
        log("dry_run_error", { instrument: t.id, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return 0;
  }

  if (process.env.DATA_MODE !== "live") throw new Error("market writes require DATA_MODE=live");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: targets, error } = await db.from("instruments").select("id,provider,provider_symbol,price_basis").eq("supported", true).order("id");
  if (error) throw new Error(error.message);

  let failures = 0;
  let lastAv = false;
  for (const t of (targets ?? []) as Target[]) {
    if (t.provider === "alphavantage" && lastAv) await sleep(15_000);
    lastAv = t.provider === "alphavantage";
    try {
      const { data: latest, error: le } = await db.from("market_bars").select("trading_date").eq("instrument_id", t.id).order("trading_date", { ascending: false }).limit(1);
      if (le) throw new Error(le.message);
      const bars = await fetchBars(t, latest?.[0]?.trading_date ?? null);
      if (bars.length) {
        const fetched_at = new Date().toISOString();
        const { error: e } = await db.from("market_bars").upsert(
          bars.map((b) => ({ instrument_id: t.id, trading_date: b.trading_date, interval: "1d", close: b.close, price_basis: t.price_basis, provider: t.provider, fetched_at })),
          { onConflict: "instrument_id,trading_date,interval,price_basis" },
        );
        if (e) throw new Error(e.message);
      }
      log("market_refreshed", { instrument: t.id, bars: bars.length, last: bars.at(-1)?.trading_date ?? latest?.[0]?.trading_date ?? null });
    } catch (e) {
      failures++;
      log("market_error", { instrument: t.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return failures ? 1 : 0;
}

main()
  .then((c) => process.exit(c))
  .catch((e) => {
    log("fatal", { error: e instanceof Error ? e.message : String(e) });
    process.exit(1);
  });
