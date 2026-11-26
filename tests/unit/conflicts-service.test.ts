import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** UCDP 응답 (쪽마다) */
const page = (rows: unknown[], totalPages = 1) => ({ TotalCount: rows.length, TotalPages: totalPages, PreviousPageUrl: "", NextPageUrl: "", Result: rows });
const war = { conflict_id: 1, location: "Russia, Ukraine", side_a: "Government of Russia (Soviet Union)", side_b: "Government of Ukraine", year: 2025, intensity_level: 2, type_of_conflict: 2, gwno_loc: "365, 369", territory_name: "" };
const minor = { ...war, conflict_id: 2, location: "Colombia", gwno_loc: "100", intensity_level: 1 };
const battle = (id: number, date = "2026-10-05") => ({ id, type_of_violence: 1, conflict_new_id: 1, conflict_name: "Russia - Ukraine", latitude: 48.5, longitude: 37.9, date_end: date, best: 4 });

type Route = (url: URL) => { status?: number; body?: unknown };

function mockFetch(route: Route) {
  const calls: { url: URL; token: string | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      calls.push({ url, token: new Headers(init?.headers).get("x-ucdp-access-token") });
      const r = route(url);
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}

async function load() {
  vi.resetModules(); // 서버 캐시를 테스트마다 새로
  return (await import("@/lib/layers/conflicts-service")).getConflicts();
}

beforeEach(() => {
  vi.stubEnv("LAYERS_OFFLINE", "");
  vi.stubEnv("UCDP_ACCESS_TOKEN", "test-token");
  vi.stubEnv("UCDP_ACD_VERSION", "");
  vi.stubEnv("UCDP_CANDIDATE_VERSIONS", "26.0.10");
  vi.useFakeTimers({ now: new Date("2026-11-26T03:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("UCDP 분쟁 레이어 서버", () => {
  it("토큰이 없으면 부르지 않고 '설정되지 않음'을 알린다 (가짜 자료 없음)", async () => {
    vi.stubEnv("UCDP_ACCESS_TOKEN", "");
    const calls = mockFetch(() => ({ body: page([]) }));
    await expect(load()).rejects.toMatchObject({ code: "CONFLICTS_NOT_CONFIGURED", status: 503 });
    expect(calls).toHaveLength(0);
  });

  it("LAYERS_OFFLINE이면 부르지 않는다", async () => {
    vi.stubEnv("LAYERS_OFFLINE", "1");
    const calls = mockFetch(() => ({ body: page([]) }));
    await expect(load()).rejects.toMatchObject({ code: "LAYERS_OFFLINE" });
    expect(calls).toHaveLength(0);
  });

  it("연간 자료(26.1 → 2025년)의 전쟁 + 후보판의 최근 전투를 모든 쪽에서 받는다. 토큰은 머리글로만", async () => {
    const calls = mockFetch((url) => {
      if (url.pathname === "/api/ucdpprioconflict/26.1") return { body: page([war, minor]) };
      if (url.pathname === "/api/gedevents/26.0.10")
        return { body: url.searchParams.get("page") === "1" ? page([battle(10), battle(11)], 2) : page([battle(11), battle(12, "2026-10-20")], 2) };
      return { status: 404 };
    });
    const res = await load();
    expect(res.acd).toEqual({ version: "26.1", year: 2025 });
    expect(res.wars.map((w) => w.id)).toEqual([1]);
    expect(res.countries).toEqual([
      { code: "RU", wars: [1] },
      { code: "UA", wars: [1] },
    ]);
    expect(res.events).toMatchObject({ versions: ["26.0.10"], from: "2026-08-28", to: "2026-10-20", count: 3, error: null }); // 겹친 사건 11은 한 번만
    expect(res.points).toHaveLength(1);
    expect(res.points[0]).toMatchObject({ events: 3, deaths: 12 });

    const acdCall = calls.find((c) => c.url.pathname.includes("ucdpprioconflict"))!;
    expect(acdCall.url.searchParams.get("Year")).toBe("2025");
    const gedCall = calls.find((c) => c.url.pathname.includes("gedevents"))!;
    expect(gedCall.url.searchParams.get("TypeOfViolence")).toBe("1");
    expect(gedCall.url.searchParams.get("StartDate")).toBe("2026-08-28");
    expect(calls.every((c) => c.token === "test-token" && !c.url.search.includes("test-token"))).toBe(true);
  });

  it("최근 사건만 실패하면 전쟁 나라는 보여 주고 실패를 알린다", async () => {
    mockFetch((url) => (url.pathname.includes("ucdpprioconflict") ? { body: page([war]) } : { status: 500 }));
    const res = await load();
    expect(res.countries.map((c) => c.code)).toEqual(["RU", "UA"]);
    expect(res.points).toEqual([]);
    expect(res.events.error).toMatch(/HTTP 500/);
  });

  it("토큰을 거절하면 그 이유를 알린다", async () => {
    mockFetch(() => ({ status: 401 }));
    await expect(load()).rejects.toMatchObject({ code: "UPSTREAM_ERROR", message: expect.stringMatching(/토큰/) });
  });

  it("응답 모양이 다르면 오류 (빈 지도로 감추지 않음)", async () => {
    mockFetch(() => ({ body: { data: [] } }));
    await expect(load()).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});
