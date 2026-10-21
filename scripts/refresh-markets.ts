/**
 * Daily market refresh (TRD §3: separate from the 15-minute news schedule; daily closes only).
 *
 *   npm run markets:refresh -- --dry-run   # list targets; fetch from the provider only if MARKET_API_KEY is set; no DB writes
 *   npm run markets:refresh                # live: upsert market_bars for supported instruments
 *
 * Env: MARKET_PROVIDER=alphavantage, MARKET_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * On provider failure existing bars are kept untouched (never zero or fake values).
 */
import { createClient } from "@supabase/supabase-js";
import { fetchDailyCloses } from "../lib/providers/market/alphavantage";

const DRY = process.argv.includes("--dry-run");
const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Seeded targets (see scripts/build-seed.ts). Used for dry-run without a DB. */
const SEED_TARGETS = [{ id: "inst-spy", provider_symbol: "SPY", price_basis: "close_unadjusted" }];

async function main() {
  const provider = process.env.MARKET_PROVIDER ?? "alphavantage";
  if (provider !== "alphavantage") throw new Error(`unsupported MARKET_PROVIDER ${provider}`);
  const key = process.env.MARKET_API_KEY;

  if (DRY) {
    log("dry_run_targets", { provider, targets: SEED_TARGETS.map((t) => t.provider_symbol) });
    if (!key) {
      log("dry_run_skip_fetch", { reason: "MARKET_API_KEY not set" });
      return 0;
    }
    for (const t of SEED_TARGETS) {
      const bars = await fetchDailyCloses(t.provider_symbol, key);
      log("dry_run_fetched", { symbol: t.provider_symbol, bars: bars.length, first: bars[0], last: bars.at(-1) });
    }
    return 0;
  }

  if (process.env.DATA_MODE !== "live") throw new Error("market writes require DATA_MODE=live");
  if (!key) throw new Error("missing MARKET_API_KEY");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: targets, error } = await db.from("instruments").select("id,provider_symbol,price_basis,provider").eq("supported", true).eq("provider", provider);
  if (error) throw new Error(error.message);

  let failures = 0;
  for (const [i, t] of (targets ?? []).entries()) {
    if (i > 0) await sleep(15_000); // free-tier friendly spacing
    try {
      const bars = await fetchDailyCloses(t.provider_symbol, key);
      if (t.price_basis !== "close_unadjusted") throw new Error("TIME_SERIES_DAILY is unadjusted; instrument basis mismatch");
      const fetched_at = new Date().toISOString();
      const { error: e } = await db.from("market_bars").upsert(
        bars.map((b) => ({ instrument_id: t.id, trading_date: b.trading_date, interval: "1d", close: b.close, price_basis: t.price_basis, provider, fetched_at })),
        { onConflict: "instrument_id,trading_date,interval,price_basis" },
      );
      if (e) throw new Error(e.message);
      log("market_refreshed", { instrument: t.id, bars: bars.length, last: bars.at(-1)?.trading_date });
    } catch (e) {
      failures++;
      log("market_error", { instrument: t.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return failures && failures === (targets ?? []).length ? 1 : 0;
}

main()
  .then((c) => process.exit(c))
  .catch((e) => {
    log("fatal", { error: e instanceof Error ? e.message : String(e) });
    process.exit(1);
  });
