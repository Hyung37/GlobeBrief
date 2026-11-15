import { describe, expect, it } from "vitest";
import { DEFAULT_QUERIES, gdeltProvider, parseGdeltResponse } from "@/lib/providers/news/gdelt";
import { parseDaily } from "@/lib/providers/market/alphavantage";
import { afterFailure, nextRetryAt } from "@/lib/pipeline/retry";

const Q = { q: "x", lang: "en" as const, country: "KR", category: "technology" as const };

describe("GDELT parsing", () => {
  it("keeps ko/en only, never uses seendate as published_at, maps sourcecountry", () => {
    const out = parseGdeltResponse(
      JSON.stringify({
        articles: [
          { url: "https://a.example/1", title: "Chip curbs", seendate: "20261014T013000Z", domain: "a.example", language: "English", sourcecountry: "United States" },
          { url: "https://b.example/2", title: "반도체", seendate: "20261014T020000Z", domain: "b.example", language: "Korean", sourcecountry: "South Korea" },
          { url: "https://c.example/3", title: "Chips", language: "Japanese" },
        ],
      }),
      Q,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ published_at: null, seen_at: "2026-10-14T01:30:00Z", source_country: "US", basis: "title_only", text: null });
    expect(out[1]).toMatchObject({ language: "ko", source_country: "KR" });
  });

  it("treats the rate-limit text body as an error, not as zero articles", () => {
    expect(() => parseGdeltResponse("Please limit requests to one every 5 seconds", Q)).toThrow(/NON_JSON/);
  });

  it("empty object → no articles", () => {
    expect(parseGdeltResponse("{}", Q)).toEqual([]);
  });
});

// GDELT throttles per IP. Since 11/13 every query was refused, and each run still waited out all
// six queries (6 s spacing + up to 30 s timeouts), burning Actions minutes on a private repo.
describe("GDELT provider stops early when throttled", () => {
  const window = { since: new Date("2026-11-14T00:00:00Z"), until: new Date("2026-11-15T00:00:00Z") };
  const ok = JSON.stringify({ articles: [] });

  it("skips the remaining queries after the first rate-limit answer", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response("Please limit requests to one every 5 seconds", { status: 429 });
    }) as unknown as typeof fetch;
    const res = await gdeltProvider(DEFAULT_QUERIES, fetchImpl, 0).fetch(window);
    expect(calls).toBe(1);
    expect(res.errors[0]).toMatch(/GDELT_RATE_LIMITED/);
    expect(res.errors.slice(1).every((e) => e.endsWith("GDELT_SKIPPED"))).toBe(true);
    expect(res.errors).toHaveLength(DEFAULT_QUERIES.length);
  });

  it("skips the rest after two failures in a row, but not after one", async () => {
    const outcomes = ["fail", "ok", "fail", "fail"];
    let calls = 0;
    const fetchImpl = (async () => {
      const o = outcomes[calls++] ?? "ok";
      if (o === "fail") throw new TypeError("fetch failed");
      return new Response(ok, { status: 200 });
    }) as unknown as typeof fetch;
    const res = await gdeltProvider(DEFAULT_QUERIES, fetchImpl, 0).fetch(window);
    expect(calls).toBe(4);
    expect(res.errors.filter((e) => e.endsWith("GDELT_SKIPPED"))).toHaveLength(DEFAULT_QUERIES.length - 4);
  });

  it("runs every query when GDELT answers normally", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response(ok, { status: 200 });
    }) as unknown as typeof fetch;
    const res = await gdeltProvider(DEFAULT_QUERIES, fetchImpl, 0).fetch(window);
    expect(calls).toBe(DEFAULT_QUERIES.length);
    expect(res.errors).toEqual([]);
  });
});

describe("Alpha Vantage parsing", () => {
  it("sorts ascending and drops non-positive closes", () => {
    const bars = parseDaily({
      "Time Series (Daily)": { "2026-10-13": { "4. close": "560.1" }, "2026-10-12": { "4. close": "0" }, "2026-10-09": { "4. close": "555.0" } },
    });
    expect(bars).toEqual([
      { trading_date: "2026-10-09", close: 555 },
      { trading_date: "2026-10-13", close: 560.1 },
    ]);
  });

  it("surfaces 200-status rate-limit notes as errors", () => {
    expect(() => parseDaily({ Note: "Thank you for using Alpha Vantage! call frequency" })).toThrow(/NOTE/);
  });
});

describe("retry policy", () => {
  it("exponential backoff with bounded jitter; Retry-After wins", () => {
    expect(nextRetryAt(1, 0, null, () => 0)).toBe(60_000);
    expect(nextRetryAt(3, 0, null, () => 0)).toBe(240_000);
    expect(nextRetryAt(2, 0, null, () => 0.999)).toBeLessThan(120_000 * 1.2);
    expect(nextRetryAt(1, 0, 30)).toBe(30_000);
  });

  it("permanent errors die immediately; retryable die after 3 attempts", () => {
    expect(afterFailure("permanent", 1)).toBe("dead");
    expect(afterFailure("retryable", 2)).toBe("retry_wait");
    expect(afterFailure("retryable", 3)).toBe("dead");
    expect(afterFailure("budget", 1)).toBe("skipped_budget");
  });
});
