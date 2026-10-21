import { describe, expect, it } from "vitest";
import { articleMarker } from "@/lib/market/timing";

const bars = [
  { trading_date: "2026-10-08", close: 1 },
  { trading_date: "2026-10-09", close: 1 },
  // 10-10, 10-11 weekend
  { trading_date: "2026-10-12", close: 1 },
  { trading_date: "2026-10-13", close: 1 },
];

describe("articleMarker", () => {
  it("converts UTC to the exchange date (KST is UTC+9)", () => {
    // 2026-10-12 20:00 UTC = 2026-10-13 05:00 KST → before the KRX close
    expect(articleMarker("2026-10-12T20:00:00Z", bars, "Asia/Seoul")).toEqual({ kind: "on_bar", local_date: "2026-10-13", after_close: false });
  });

  it("flags after-close publication in New York", () => {
    // 21:30 UTC = 17:30 EDT
    expect(articleMarker("2026-10-12T21:30:00Z", bars, "America/New_York")).toMatchObject({ kind: "on_bar", after_close: true });
  });

  it("weekend publication is not drawn but points to the next trading day", () => {
    expect(articleMarker("2026-10-10T03:00:00Z", bars, "Asia/Seoul")).toEqual({
      kind: "non_trading",
      local_date: "2026-10-10",
      next_trading_date: "2026-10-12",
    });
  });

  it("outside the chart range is reported, not snapped to the edge", () => {
    expect(articleMarker("2026-09-01T00:00:00Z", bars, "Asia/Seoul")).toMatchObject({ kind: "outside", side: "before" });
    expect(articleMarker("2026-10-20T00:00:00Z", bars, "Asia/Seoul")).toMatchObject({ kind: "outside", side: "after" });
  });

  it("missing publish date or bars", () => {
    expect(articleMarker(null, bars, "Asia/Seoul")).toEqual({ kind: "none", reason: "no_published_at" });
    expect(articleMarker("2026-10-12T00:00:00Z", [], "Asia/Seoul")).toEqual({ kind: "none", reason: "no_bars" });
  });
});
