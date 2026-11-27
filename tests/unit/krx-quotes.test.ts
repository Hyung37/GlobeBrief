import { afterEach, describe, expect, it, vi } from "vitest";

// lib/quotes/krx.mjs (화면 시세용 KRX 클라이언트) — 날짜별 캐시와 지수 줄 찾기
const kospi = { BAS_DD: "20261103", IDX_NM: "코스피", CLSPRC_IDX: "5648.79", FLUC_RT: "-3.59" };
const other = { BAS_DD: "20261103", IDX_NM: "코스피 200", CLSPRC_IDX: "780.12", FLUC_RT: "-3.80" };
const item = { id: "KOSPI", kind: "index", api: "idx/kospi_dd_trd", name: "코스피" };

function mockKrx(rows: unknown[]) {
  const fetch = vi.fn(async () => new Response(JSON.stringify({ OutBlock_1: rows }), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
async function load() {
  vi.resetModules(); // 모듈 안 캐시를 테스트마다 새로
  return import("@/lib/quotes/krx.mjs");
}
afterEach(() => vi.unstubAllGlobals());

describe("KRX 지수 줄", () => {
  it("이름이 맞는 줄을 쓴다", async () => {
    mockKrx([other, kospi]);
    const krx = await load();
    expect(await krx.fetchItemOn("k", item, "20261103", { today: "20261127" })).toMatchObject({ name: "코스피", close: 5648.79 });
  });
  it("이름이 없으면 다른 지수(첫 줄)를 코스피로 보여 주지 않고 오류", async () => {
    mockKrx([other]);
    const krx = await load();
    await expect(krx.fetchItemOn("k", item, "20261103", { today: "20261127" })).rejects.toThrow(/코스피/);
  });
});

describe("KRX 날짜별 캐시", () => {
  it("같은 날짜를 동시에 찾으면 호출은 한 번", async () => {
    const fetch = mockKrx([kospi]);
    const krx = await load();
    await Promise.all([1, 2, 3].map(() => krx.fetchItemOn("k", item, "20261103", { today: "20261127" })));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("오래 켜진 서버에서 끝없이 쌓이지 않게 최근에 쓴 날짜만 남긴다", async () => {
    const fetch = mockKrx([kospi]);
    const krx = await load();
    const days = Array.from({ length: krx.MAX_CACHED_DAYS + 1 }, (_, i) => String(20200101 + i));
    for (const d of days) await krx.fetchItemOn("k", item, d, { today: "20261127" });
    expect(fetch).toHaveBeenCalledTimes(days.length);
    await krx.fetchItemOn("k", item, days.at(-1)!, { today: "20261127" }); // 최근 것은 남아 있음
    expect(fetch).toHaveBeenCalledTimes(days.length);
    await krx.fetchItemOn("k", item, days[0], { today: "20261127" }); // 가장 오래된 것은 밀려남
    expect(fetch).toHaveBeenCalledTimes(days.length + 1);
  });
});
