import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// KRX가 응답하지 않을 때: 코스피·코스닥은 DB(market_bars)에 저장된 마지막 실제 종가를 "저장된 값" 경고와 함께 보여 준다.
// 가짜 값으로 메우지 않는다 — 저장된 것이 없으면 오류 그대로 (AGENTS.md 원칙 1).
const timeout = () => vi.fn(async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); });

async function load() {
  vi.resetModules(); // krx.mjs의 날짜별 캐시·장애 대기를 테스트마다 새로
  return import("@/lib/quotes/service");
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const saved = [
  { date: "2026-11-27", close: 3950.1 },
  { date: "2026-11-28", close: 4000 },
  { date: "2026-12-01", close: 4040 },
];

describe("KRX 장애 때 저장된 종가", () => {
  it("코스피: KRX가 시간 초과면 저장된 마지막 종가에 경고를 붙여 돌려준다", async () => {
    vi.stubEnv("KRX_API_KEY", "k");
    vi.stubGlobal("fetch", timeout());
    const { getQuote, BENCHMARKS } = await load();
    const loader = vi.fn(async () => saved);
    const q = await getQuote(BENCHMARKS.find((b) => b.id === "KOSPI")!, 20, { saved: loader });
    expect(loader).toHaveBeenCalledWith("KOSPI", 21); // 첫날 등락까지 계산하려고 하루 더
    expect(q.error).toBeNull();
    expect(q.warning?.message).toMatch(/KRX.*15초/);
    expect(q.latest).toMatchObject({ date: "20261201", close: 4040, change: 40, changePct: 1, open: null, volume: null });
    expect(q.history.map((b) => b.date)).toEqual(["20261127", "20261128", "20261201"]);
    expect(q.history[0]).toMatchObject({ change: null, changePct: null }); // 그 전날이 없으면 등락은 비워 둔다
  });

  it("저장된 종가도 없으면 KRX 오류를 그대로 보여 준다", async () => {
    vi.stubEnv("KRX_API_KEY", "k");
    vi.stubGlobal("fetch", timeout());
    const { getQuote, BENCHMARKS } = await load();
    const q = await getQuote(BENCHMARKS.find((b) => b.id === "KOSDAQ")!, 20, { saved: async () => [] });
    expect(q.latest).toBeNull();
    expect(q.error?.message).toMatch(/KRX.*15초/);
  });

  it("저장된 값을 읽다 실패해도 KRX 오류를 그대로 보여 준다", async () => {
    vi.stubEnv("KRX_API_KEY", "k");
    vi.stubGlobal("fetch", timeout());
    const { getQuote, BENCHMARKS } = await load();
    const q = await getQuote(BENCHMARKS.find((b) => b.id === "KOSPI")!, 20, { saved: async () => { throw new Error("db down"); } });
    expect(q.latest).toBeNull();
    expect(q.error?.message).toMatch(/KRX.*15초/);
  });

  it("개별 종목은 DB에 저장하지 않으므로 저장된 값을 찾지 않는다", async () => {
    vi.stubEnv("KRX_API_KEY", "k");
    vi.stubGlobal("fetch", timeout());
    const { getQuote, parseQuoteId } = await load();
    const loader = vi.fn(async () => saved);
    const q = await getQuote(parseQuoteId("KOSPI:005930")!, 20, { saved: loader });
    expect(loader).not.toHaveBeenCalled();
    expect(q.error).not.toBeNull();
  });

  it("KRX가 시간 초과된 직후에는 다시 기다리지 않고 바로 실패한다 (다음 요청이 15초씩 막히지 않게)", async () => {
    vi.stubEnv("KRX_API_KEY", "k");
    const fetch = timeout();
    vi.stubGlobal("fetch", fetch);
    const { getQuote, BENCHMARKS } = await load();
    await getQuote(BENCHMARKS.find((b) => b.id === "KOSPI")!);
    await getQuote(BENCHMARKS.find((b) => b.id === "KOSDAQ")!);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
