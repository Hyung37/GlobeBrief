import "server-only";
// 한국(KRX)·미국(Alpha Vantage) 일별 시세와 원/달러 환율을 한 모양(Quote)으로 돌려준다.
// 실제 데이터만 쓴다 — 받지 못하면 error를 채우고, 가짜 값으로 메우지 않는다 (AGENTS.md 원칙 1).
import { findLatest, history, listStocks, parseStock as parseKrxStock, INDEXES, KrxError } from "./krx.mjs";
import { usLatest, usHistory, listUsSymbols, fxLatest, fxHistory, usageToday, AvError, KOREAN_NAMES } from "./us.mjs";
import type { QuoteDef, Quote, QuoteBar, UniverseItem } from "./types";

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
const bar = (r: Row): QuoteBar => ({
  date: r.date, close: r.close ?? 0, change: r.change ?? null, changePct: r.changePct ?? null,
  open: num(r.open), high: num(r.high), low: num(r.low), volume: num(r.volume), value: num(r.value),
});

/** 상세 화면 기간: 1개월(20거래일) · 3개월(60거래일). KRX는 날짜마다 호출해서 더 길게는 느리다 */
export const HISTORY_DAYS = [20, 60] as const;

async function load(def: QuoteDef, days: number): Promise<{ latest: Row & { warning?: unknown }; rows: Row[] }> {
  if (def.kind === "fx") return { latest: await fxLatest(avKey(), def.code), rows: await fxHistory(avKey(), def.code, days) };
  if (def.market === "US") {
    const item = { code: def.code };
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

export async function getQuote(def: QuoteDef, days = 20): Promise<Quote> {
  if (offline()) return { ...def, name: null, alias: null, latest: null, history: [], error: OFFLINE_ERROR, warning: null };
  try {
    const { latest, rows } = await load(def, days);
    const { warning, ...l } = latest;
    return {
      ...def,
      name: (l.name as string | undefined) ?? null,
      alias: def.market === "US" ? ((KOREAN_NAMES as Record<string, string[]>)[def.code]?.[0] ?? null) : null,
      latest: { ...bar(l), open: num(l.open), high: num(l.high), low: num(l.low), volume: num(l.volume), marketCap: num(l.marketCap) },
      history: rows.map(bar),
      error: null,
      warning: warning ? errInfo(warning) : null,
    };
  } catch (e) {
    return { ...def, name: null, alias: null, latest: null, history: [], error: errInfo(e), warning: null };
  }
}

/** 대표 지수·환율. KRX는 한 번에 1~2초씩 걸려 차례로 받는다 (호출 한도·서버 부하). */
export async function getOverview(): Promise<{ items: Quote[]; avUsage: { count: number; limit: number } }> {
  const items: Quote[] = [];
  for (const b of BENCHMARKS) items.push(await getQuote(b));
  return { items, avUsage: usageToday() };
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
