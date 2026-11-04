import { describe, expect, it, vi } from "vitest";
import { fetchKrxIndexCloses, krxDatesToFetch, parseKrxIndexDaily, parseKrxSymbol } from "@/lib/providers/market/krx";

// Shape verified against the live API on 2026-11-04 (docs/DATA_SOURCES.md).
const day = (rows: Record<string, string>[]) => ({ OutBlock_1: rows });
const kospiRow = { BAS_DD: "20261103", IDX_CLSS: "KOSPI", IDX_NM: "코스피", CLSPRC_IDX: "5648.79", FLUC_RT: "-3.59" };
const otherRow = { BAS_DD: "20261103", IDX_CLSS: "KOSPI", IDX_NM: "코스피 200", CLSPRC_IDX: "780.12", FLUC_RT: "-3.80" };

describe("parseKrxSymbol", () => {
  it("splits endpoint and index name", () => {
    expect(parseKrxSymbol("kospi_dd_trd:코스피")).toEqual({ endpoint: "kospi_dd_trd", indexName: "코스피" });
  });
  it("rejects unknown endpoints and missing names", () => {
    expect(() => parseKrxSymbol("stk_bydd_trd:삼성전자")).toThrow("KRX_BAD_SYMBOL");
    expect(() => parseKrxSymbol("kospi_dd_trd")).toThrow("KRX_BAD_SYMBOL");
  });
});

describe("parseKrxIndexDaily", () => {
  it("picks the exact index row and converts the date", () => {
    expect(parseKrxIndexDaily(day([otherRow, kospiRow]), "코스피")).toEqual({ trading_date: "2026-11-03", close: 5648.79 });
  });

  it("accepts comma-formatted numbers", () => {
    expect(parseKrxIndexDaily(day([{ ...kospiRow, CLSPRC_IDX: "5,648.79" }]), "코스피")?.close).toBe(5648.79);
  });

  it("returns null when the date has no data yet (holiday or not published)", () => {
    expect(parseKrxIndexDaily(day([]), "코스피")).toBeNull();
  });

  it("never turns a missing or zero close into a price", () => {
    expect(parseKrxIndexDaily(day([{ ...kospiRow, CLSPRC_IDX: "-" }]), "코스피")).toBeNull();
    expect(parseKrxIndexDaily(day([{ ...kospiRow, CLSPRC_IDX: "0" }]), "코스피")).toBeNull();
  });

  it("fails loudly when rows exist but the index is gone (schema/name change)", () => {
    expect(() => parseKrxIndexDaily(day([otherRow]), "코스피")).toThrow("KRX_INDEX_NOT_FOUND");
  });

  it("maps the unapproved-service response to an error", () => {
    expect(() => parseKrxIndexDaily({ respMsg: "Unauthorized API Call", respCode: "401" }, "코스피")).toThrow("KRX_UNAUTHORIZED");
  });

  it("rejects bodies without the result block", () => {
    expect(() => parseKrxIndexDaily({ foo: 1 }, "코스피")).toThrow("KRX_BAD_RESPONSE");
  });
});

describe("krxDatesToFetch", () => {
  it("backfills weekdays only, oldest first, up to today", () => {
    // 2026-11-04 is a Wednesday; 7 calendar days back covers Thu 10/29 .. Wed 11/04.
    expect(krxDatesToFetch(null, "2026-11-04", 7)).toEqual(["20261029", "20261030", "20261102", "20261103", "20261104"]);
  });

  it("continues from the day after the last stored bar", () => {
    expect(krxDatesToFetch("2026-11-02", "2026-11-04", 120)).toEqual(["20261103", "20261104"]);
  });

  it("returns nothing when already up to date", () => {
    expect(krxDatesToFetch("2026-11-04", "2026-11-04", 120)).toEqual([]);
  });
});

describe("fetchKrxIndexCloses", () => {
  it("sends AUTH_KEY as a header, skips empty days, and returns bars oldest first", async () => {
    const fetchImpl = vi.fn(async (url: URL | string) => {
      const d = new URL(String(url)).searchParams.get("basDd");
      const body = d === "20261103" ? day([{ ...kospiRow }]) : d === "20261102" ? day([{ ...kospiRow, BAS_DD: "20261102", CLSPRC_IDX: "5859.08" }]) : day([]);
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const bars = await fetchKrxIndexCloses("kospi_dd_trd:코스피", ["20261103", "20261102", "20261104"], "secret-key", fetchImpl as unknown as typeof fetch, 0);
    expect(bars).toEqual([
      { trading_date: "2026-11-02", close: 5859.08 },
      { trading_date: "2026-11-03", close: 5648.79 },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toContain("https://data-dbg.krx.co.kr/svc/apis/idx/kospi_dd_trd?basDd=");
    expect(String(url)).not.toContain("secret-key");
    expect((init.headers as Record<string, string>).AUTH_KEY).toBe("secret-key");
  });

  it("surfaces HTTP errors without the key", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ respMsg: "Unauthorized API Call", respCode: "401" }), { status: 401 }));
    await expect(fetchKrxIndexCloses("kosdaq_dd_trd:코스닥", ["20261103"], "secret-key", fetchImpl as unknown as typeof fetch, 0)).rejects.toThrow(/^KRX_UNAUTHORIZED$/);
  });
});
