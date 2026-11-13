import { describe, expect, it } from "vitest";
import { MAX_WATCH, parseWatchTarget, toggleWatch } from "@/lib/watchlist";

describe("parseWatchTarget", () => {
  it("accepts known country codes (any case) and normalizes to upper case", () => {
    expect(parseWatchTarget("country", "kr")).toBe("KR");
    expect(parseWatchTarget("country", "DE")).toBe("DE");
  });

  it("rejects unknown or malformed country codes", () => {
    expect(parseWatchTarget("country", "ZZ")).toBeNull();
    expect(parseWatchTarget("country", "KOR")).toBeNull();
    expect(parseWatchTarget("country", "")).toBeNull();
  });

  it("accepts KRX and US stock ids in the quote id format", () => {
    expect(parseWatchTarget("stock", "KOSPI:005930")).toBe("KOSPI:005930");
    expect(parseWatchTarget("stock", "KOSDAQ:247540")).toBe("KOSDAQ:247540");
    expect(parseWatchTarget("stock", "US:AAPL")).toBe("US:AAPL");
    expect(parseWatchTarget("stock", "US:BRK.B")).toBe("US:BRK.B");
  });

  it("rejects benchmarks, FX and malformed stock ids", () => {
    for (const bad of ["KOSPI", "FX:USDKRW", "US:aapl", "KOSPI:5930", "NYSE:IBM", "US:", "KOSPI:005930;drop"]) {
      expect(parseWatchTarget("stock", bad), bad).toBeNull();
    }
  });
});

describe("toggleWatch", () => {
  it("adds at the end and is idempotent", () => {
    expect(toggleWatch(["KR"], "US", true, "country")).toEqual({ ok: true, list: ["KR", "US"] });
    expect(toggleWatch(["KR", "US"], "US", true, "country")).toEqual({ ok: true, list: ["KR", "US"] });
  });

  it("removes, and removing a missing item is a no-op", () => {
    expect(toggleWatch(["KR", "US"], "KR", false, "country")).toEqual({ ok: true, list: ["US"] });
    expect(toggleWatch(["US"], "KR", false, "country")).toEqual({ ok: true, list: ["US"] });
  });

  it("refuses to add past the per-kind limit but still allows removing", () => {
    const full = Array.from({ length: MAX_WATCH.stock }, (_, i) => `KOSPI:${String(i).padStart(6, "0")}`);
    expect(toggleWatch(full, "US:AAPL", true, "stock")).toEqual({ ok: false, reason: "LIMIT" });
    expect(toggleWatch(full, full[0], false, "stock")).toEqual({ ok: true, list: full.slice(1) });
  });
});
