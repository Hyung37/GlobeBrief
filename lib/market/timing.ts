import type { Bar } from "../contracts/domain";

/** Regular-session close (local time) per exchange timezone. Holidays come from the bar data itself. */
const CLOSE_HHMM: Record<string, number> = {
  "Asia/Seoul": 1530,
  "Asia/Tokyo": 1530,
  "America/New_York": 1600,
};

export type ArticleMarker =
  | { kind: "none"; reason: "no_published_at" | "no_bars" }
  | { kind: "outside"; local_date: string; side: "before" | "after" }
  | { kind: "on_bar"; local_date: string; after_close: boolean }
  /** Weekend/holiday or a date without a bar: not drawn; next trading date given for context. */
  | { kind: "non_trading"; local_date: string; next_trading_date: string | null };

function localParts(iso: string, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hhmm: Number(p.hour) * 100 + Number(p.minute) };
}

/** Where (if anywhere) an article belongs on a daily-close chart. Never snaps to the chart edge. */
export function articleMarker(publishedAt: string | null, bars: Bar[], exchangeTz: string): ArticleMarker {
  if (!publishedAt) return { kind: "none", reason: "no_published_at" };
  if (bars.length === 0) return { kind: "none", reason: "no_bars" };
  const { date, hhmm } = localParts(publishedAt, exchangeTz);
  const first = bars[0].trading_date;
  const last = bars[bars.length - 1].trading_date;
  if (date < first) return { kind: "outside", local_date: date, side: "before" };
  if (date > last) return { kind: "outside", local_date: date, side: "after" };
  if (bars.some((b) => b.trading_date === date)) {
    return { kind: "on_bar", local_date: date, after_close: hhmm >= (CLOSE_HHMM[exchangeTz] ?? 1600) };
  }
  return { kind: "non_trading", local_date: date, next_trading_date: bars.find((b) => b.trading_date > date)?.trading_date ?? null };
}
