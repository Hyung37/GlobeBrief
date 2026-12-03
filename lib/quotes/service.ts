import "server-only";
// 한국(KRX)·미국(Alpha Vantage) 일별 시세와 원/달러 환율을 한 모양(Quote)으로 돌려준다.
// 실제 데이터만 쓴다 — 받지 못하면 error를 채우고, 가짜 값으로 메우지 않는다 (AGENTS.md 원칙 1).
import { findLatest, history, listStocks, parseStock as parseKrxStock, INDEXES, KrxError } from "./krx.mjs";
import { usLatest, usHistory, listUsSymbols, isListedUsSymbol, fxLatest, fxHistory, usageToday, AvError, KOREAN_NAMES, fetchDaily, setDailyFetcher } from "./us.mjs";
import type { QuoteDef, Quote, QuoteBar, UniverseItem } from "./types";
import { shared } from "../layers/cache";

// ── 미국 시세·환율: 여러 서버가 함께 쓰는 캐시 (Alpha Vantage 하루 25회 한도 보호) ──
// Vercel은 서버를 여러 개 띄워 서버마다의 파일·메모리 캐시로는 같은 종목을 서버 수만큼 받게 된다.
// 그날 기대한 거래일까지 다 들어온 시세만 공유 캐시에 넣는다(종목·거래일별). 아직 덜 들어왔으면(휴장일·마감 직후)
// 공유하지 않고 이 서버의 기존 규칙(3시간 뒤 다시, 두 번이면 휴장으로 봄)을 따른다.
type DailyRow = { date: string };
const incomplete = new Map<string, DailyRow[]>();
const INCOMPLETE = "AV_DAILY_INCOMPLETE";
setDailyFetcher(async (key: string, sym: string, expected: string) => {
  const load = shared(`quotes:av-daily:v1:${sym}:${expected}`, 3 * 86400, async () => {
    const rows = (await fetchDaily(key, sym)) as DailyRow[];
    if ((rows.at(-1)?.date ?? "") < expected) {
      incomplete.set(sym, rows);
      throw new Error(INCOMPLETE); // 던진 결과는 공유 캐시에 저장되지 않는다
    }
    return rows;
  });
  try {
    return await load();
  } catch (e) {
    const rows = incomplete.get(sym);
    if (e instanceof Error && e.message === INCOMPLETE && rows) {
      incomplete.delete(sym);
      return rows;
    }
    throw e;
  }
});

const krxKey = () => process.env.KRX_API_KEY?.trim() ?? "";
/** QUOTES_OFFLINE=1: 외부 시세 API를 부르지 않는다 (E2E·오프라인 시연. TRD §14.2 "E2E는 외부 호출 없음") */
const offline = () => process.env.QUOTES_OFFLINE === "1";
const OFFLINE_ERROR = { message: "시세 조회를 끈 환경입니다 (QUOTES_OFFLINE=1)", hint: "" };
const avKey = () => process.env.ALPHA_VANTAGE_API_KEY?.trim() ?? "";

/** 한국·미국 대표 지수와 환율 — 일정표의 예측 대상 4종목 + 원/달러 */
export const BENCHMARKS: QuoteDef[] = [
  { id: "KOSPI", kind: "index", country: "KR", market: "KOSPI", code: "KOSPI", label: "코스피", label_en: "KOSPI", currency: "PT" },
  { id: "KOSDAQ", kind: "index", country: "KR", market: "KOSDAQ", code: "KOSDAQ", label: "코스닥", label_en: "KOSDAQ", currency: "PT" },
  { id: "US:SPY", kind: "index", country: "US", market: "US", code: "SPY", label: "S&P 500 (SPY)", label_en: "S&P 500 (SPY)", currency: "USD" },
  { id: "US:QQQ", kind: "index", country: "US", market: "US", code: "QQQ", label: "나스닥 100 (QQQ)", label_en: "Nasdaq 100 (QQQ)", currency: "USD" },
  { id: "FX:USDKRW", kind: "fx", country: "KR", market: "FX", code: "USDKRW", label: "원/달러 환율", label_en: "USD/KRW", currency: "KRW" },
];
const BENCHMARK_BY_ID = new Map(BENCHMARKS.map((b) => [b.id, b]));

/** "KOSPI:005930" · "KOSDAQ:247540" · "US:AAPL" · 대표 지수 id → 정의. 형식이 틀리면 null. */
export function parseQuoteId(id: string): QuoteDef | null {
  const b = BENCHMARK_BY_ID.get(id);
  if (b) return b;
  const us = /^US:([A-Z][A-Z0-9.]{0,9})$/.exec(id);
  if (us) return { id, kind: "stock", country: "US", market: "US", code: us[1], label: us[1], currency: "USD" };
  try {
    const s = parseKrxStock(id);
    if (s.id !== id) return null;
    return { id, kind: "stock", country: "KR", market: s.market, code: s.code, label: s.code, currency: "KRW" };
  } catch {
    return null;
  }
}

const errInfo = (e: unknown) =>
  e instanceof KrxError || e instanceof AvError
    ? { message: e.message, hint: e.hint ?? "" }
    : { message: e instanceof Error ? e.message : String(e), hint: "" };

type Row = { date: string; close: number | null; change?: number | null; changePct?: number | null; name?: string; [k: string]: unknown };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
// 종가가 비어 있는 줄(KRX "-" 등)은 0으로 메우지 않고 뺀다 (가짜 값 금지)
const hasClose = (r: Row): r is Row & { close: number } => num(r.close) !== null;
const bar = (r: Row & { close: number }): QuoteBar => ({
  date: r.date, close: r.close, change: r.change ?? null, changePct: r.changePct ?? null,
  open: num(r.open), high: num(r.high), low: num(r.low), volume: num(r.volume), value: num(r.value),
});

/** 상세 화면 기간: 1개월(20거래일) · 3개월(60거래일). KRX는 날짜마다 호출해서 더 길게는 느리다 */
export const HISTORY_DAYS = [20, 60] as const;

async function load(def: QuoteDef, days: number): Promise<{ latest: Row & { warning?: unknown }; rows: Row[] }> {
  if (def.kind === "fx") return { latest: await fxLatest(avKey(), def.code), rows: await fxHistory(avKey(), def.code, days) };
  if (def.market === "US") {
    // 대표 지수(SPY·QQQ)는 남겨 둔 호출 몫을 쓸 수 있다. 개별 종목은 미국 상장 목록에 있어야 부른다(없는 심볼로 하루 한도를 쓰지 않게)
    const priority = def.kind === "index";
    if (!priority && (await isListedUsSymbol(def.code)) === false)
      throw new AvError(`미국 상장 종목 목록에 없는 심볼입니다: ${def.code}`, { hint: "종목 검색에서 골라 주세요." });
    const item = { code: def.code, priority };
    return { latest: await usLatest(avKey(), item), rows: await usHistory(avKey(), item, days) };
  }
  const item =
    def.kind === "index"
      ? { id: def.id, kind: "index", ...INDEXES[def.code as keyof typeof INDEXES] }
      : parseKrxStock(def.id);
  const latest = await findLatest(krxKey(), item);
  if (!latest.date) throw new KrxError(`최근 거래일 데이터가 없습니다 (조회: ${latest.tried.join(", ")})`);
  return { latest: latest as Row, rows: await history(krxKey(), item, days) };
}

/** DB(market_bars)에 저장된 일별 종가를 최근 count개까지, 오래된 것 → 최신 순으로. date는 YYYY-MM-DD */
export type SavedBars = (quoteId: string, count: number) => Promise<{ date: string; close: number }[]>;
export interface QuoteOptions {
  /** KRX가 응답하지 않을 때 코스피·코스닥은 저장된 실제 종가를 "저장된 값" 경고와 함께 보여 준다 */
  saved?: SavedBars;
}
/** 매일 DB에 종가를 저장하는 대표 지수 → instruments.id (scripts/refresh-markets.ts) */
export const SAVED_INSTRUMENTS: Record<string, string> = { KOSPI: "inst-kospi", KOSDAQ: "inst-kosdaq" };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 저장된 종가로 만든 시세. 등락은 바로 전 저장일 종가와 비교한다(전날이 없으면 비움). 없으면 null */
async function savedQuote(def: QuoteDef, days: number, saved: SavedBars, reason: { message: string; hint: string }): Promise<Quote | null> {
  let rows: { date: string; close: number }[];
  try {
    rows = await saved(def.id, days + 1);
  } catch {
    return null; // 저장된 값도 못 읽으면 원래 KRX 오류를 그대로 보여 준다
  }
  const closes = rows.filter((r) => Number.isFinite(r.close) && r.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (!closes.length) return null;
  const bars: QuoteBar[] = closes.map((r, i) => {
    const prev = closes[i - 1]?.close;
    return {
      date: r.date.replaceAll("-", ""),
      close: r.close,
      change: prev ? round2(r.close - prev) : null,
      changePct: prev ? round2(((r.close - prev) / prev) * 100) : null,
      open: null, high: null, low: null, volume: null, value: null,
    };
  });
  const history = bars.slice(-days);
  const last = history.at(-1)!;
  return {
    ...def,
    name: null,
    alias: null,
    latest: { ...last, open: null, high: null, low: null, volume: null, marketCap: null },
    history,
    error: null,
    warning: reason,
  };
}

export async function getQuote(def: QuoteDef, days = 20, opts: QuoteOptions = {}): Promise<Quote> {
  if (offline()) return { ...def, name: null, alias: null, latest: null, history: [], error: OFFLINE_ERROR, warning: null };
  try {
    const { latest, rows } = await load(def, days);
    const { warning, ...l } = latest;
    if (!hasClose(l)) throw new Error(`최근 거래일(${l.date})의 종가가 비어 있습니다.`);
    return {
      ...def,
      name: (l.name as string | undefined) ?? null,
      alias: def.market === "US" ? ((KOREAN_NAMES as Record<string, string[]>)[def.code]?.[0] ?? null) : null,
      latest: { ...bar(l), open: num(l.open), high: num(l.high), low: num(l.low), volume: num(l.volume), marketCap: num(l.marketCap) },
      history: rows.filter(hasClose).map(bar),
      error: null,
      warning: warning ? errInfo(warning) : null,
    };
  } catch (e) {
    const error = errInfo(e);
    const fallback = opts.saved && SAVED_INSTRUMENTS[def.id] ? await savedQuote(def, days, opts.saved, error) : null;
    return fallback ?? { ...def, name: null, alias: null, latest: null, history: [], error, warning: null };
  }
}

/**
 * 대표 지수·환율. 코스피·코스닥(KRX)은 서로 다른 API라 같이 받고, 미국 지수·환율(Alpha Vantage)은 호출 한도 때문에 차례로 받는다.
 * 두 묶음은 동시에 — KRX가 응답하지 않을 때 화면이 그 시간을 두 번 기다리지 않게.
 * 호출 수는 서버마다 따로 세므로 여러 서버로 도는 Vercel에서는 보여 주지 않는다 (틀린 숫자를 보여 주지 않게)
 */
export async function getOverview(opts: QuoteOptions = {}): Promise<{ items: Quote[]; avUsage: { count: number; limit: number } | null }> {
  const kr = BENCHMARKS.filter((b) => b.country === "KR" && b.kind !== "fx");
  const rest = BENCHMARKS.filter((b) => !kr.includes(b));
  const [krQuotes, restQuotes] = await Promise.all([
    Promise.all(kr.map((b) => getQuote(b, 20, opts))),
    (async () => {
      const out: Quote[] = [];
      for (const b of rest) out.push(await getQuote(b, 20, opts));
      return out;
    })(),
  ]);
  const byId = new Map([...krQuotes, ...restQuotes].map((q) => [q.id, q]));
  return { items: BENCHMARKS.map((b) => byId.get(b.id)!), avUsage: process.env.VERCEL ? null : usageToday() };
}

/** 종목 검색 목록: 한국 전 종목(가장 최근 거래일) + 미국 상장 종목(나스닥 공개 목록) */
export async function getUniverse(): Promise<{ items: UniverseItem[]; errors: { market: string; message: string; hint: string }[] }> {
  if (offline()) return { items: [], errors: [{ market: "KR", ...OFFLINE_ERROR }, { market: "US", ...OFFLINE_ERROR }] };
  const { stocks, errors } = await listStocks(krxKey());
  const items: UniverseItem[] = stocks.map((s) => ({
    id: s.id, country: "KR" as const, market: s.market, exchange: s.market, code: String(s.code), name: String(s.name),
    close: s.close ?? undefined, changePct: s.changePct ?? undefined, marketCap: s.marketCap ?? undefined, aliases: [], etf: false,
  }));
  const errs = errors.map(({ market, error }: { market: string; error: unknown }) => ({ market, ...errInfo(error) }));
  try {
    for (const s of await listUsSymbols())
      items.push({ id: s.id, country: "US", market: "US", exchange: s.exchange, code: s.code, name: s.name, aliases: s.aliases, weight: s.weight, etf: s.etf });
  } catch (e) {
    errs.push({ market: "US", ...errInfo(e) });
  }
  return { items, errors: errs };
}
