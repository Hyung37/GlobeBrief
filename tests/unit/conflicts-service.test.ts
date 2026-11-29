import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** UCDP 응답 (쪽마다) */
const page = (rows: unknown[], totalPages = 1) => ({ TotalCount: rows.length, TotalPages: totalPages, PreviousPageUrl: "", NextPageUrl: "", Result: rows });
/** 나라별 연간 폭력 (organizedviolencecy) */
const cy = (country_id: number, sb: number, ns = 0, os = 0) => ({
  country: String(country_id), country_id, year: 2025, sb_total_deaths_best: sb, ns_total_deaths_best: ns, os_total_deaths_best: os,
  sb_dyad_names: "NO_DYAD", ns_dyad_names: "NO_DYAD", os_dyad_names: "NO_DYAD",
});
const battle = (id: number, date = "2026-10-05", where_prec = 1, best = 4, type = 1) => ({ id, type_of_violence: type, conflict_new_id: 1, conflict_name: "Russia - Ukraine", country_id: 369, latitude: 48.5, longitude: 37.9, date_end: date, best, where_prec });

type Route = (url: URL) => { status?: number; body?: unknown };

function mockFetch(route: Route) {
  const calls: { url: URL; token: string | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      calls.push({ url, token: new Headers(init?.headers).get("x-ucdp-access-token") });
      const r = route(url); // 던지면 네트워크 오류·시간 초과처럼 거부된다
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

  it("나라별 연간 폭력(26.1 → 2025년, 세 종류 합) + 후보판의 최근 사건(세 종류)을 모든 쪽에서 받는다. 쪽 번호는 0부터. 토큰은 머리글로만", async () => {
    // 실제 UCDP처럼: 쪽 번호는 0부터, 범위 밖 쪽은 빈 결과 (2026-11-27 실제 응답으로 확인)
    const calls = mockFetch((url) => {
      const n = Number(url.searchParams.get("page"));
      if (url.pathname === "/api/organizedviolencecy/26.1") return { body: n === 0 ? page([cy(369, 90000, 0, 345), cy(70, 0, 7800, 104), cy(135, 3, 10)]) : page([]) };
      if (url.pathname === "/api/gedevents/26.0.10")
        return {
          body:
            n === 0
              ? page([battle(10), battle(11), battle(14, "2026-10-06", 1, 3, 3)], 2)
              : n === 1
                ? page([battle(11), battle(12, "2026-10-20"), battle(13, "2026-10-31", 6, 5640)], 2)
                : page([], 2),
        };
      return { status: 404 };
    });
    const res = await load();
    expect(res.year).toBe(2025);
    expect(res.version).toBe("26.1");
    expect(res.countries.map((c) => [c.code, c.tier, c.deaths.total])).toEqual([
      ["UA", 4, 90345],
      ["MX", 3, 7904],
    ]); // 페루 13명은 25명 미만이라 빠짐
    // 겹친 사건 11은 한 번만. 나라 단위 사건 13은 세지만 점으로 그리지 않는다
    expect(res.events).toMatchObject({ versions: ["26.0.10"], from: "2026-08-28", to: "2026-10-31", count: 5, deaths: 5655, error: null });
    expect(res.events.byType).toEqual({ state: { count: 4, deaths: 5652 }, nonstate: { count: 0, deaths: 0 }, onesided: { count: 1, deaths: 3 } });
    expect(res.events.countryLevel).toEqual({ count: 1, deaths: 5640 });
    // 나라 카드의 '최근 사건' 줄: 나라 단위 사건(13)도 그 나라 사건으로 센다
    expect(res.events.byCountry).toEqual({ UA: { count: 5, deaths: 5655 } });
    expect(res.points.map((p) => [p.violence, p.events, p.deaths])).toEqual([
      ["state", 3, 12],
      ["onesided", 1, 3],
    ]);

    const pages = (part: string) => calls.filter((c) => c.url.pathname.includes(part)).map((c) => c.url.searchParams.get("page"));
    // 사건은 앞 4쪽을 동시에 받는다 (UCDP가 1,000건 한 쪽에 20~30초 걸려 차례로 받으면 2분이 넘었다 — 2026-11-28 실측)
    // 범위 밖 쪽(2·3)은 빈 결과라 버린다
    expect(new Set(pages("gedevents"))).toEqual(new Set(["0", "1", "2", "3"]));
    expect(new Set(pages("organizedviolencecy"))).toEqual(new Set(["0"]));
    const cyCall = calls.find((c) => c.url.pathname.includes("organizedviolencecy"))!;
    expect(cyCall.url.searchParams.get("Year")).toBe("2025");
    const gedCall = calls.find((c) => c.url.pathname.includes("gedevents"))!;
    expect(gedCall.url.searchParams.get("TypeOfViolence")).toBeNull(); // 세 종류 모두
    expect(gedCall.url.searchParams.get("StartDate")).toBe("2026-08-28");
    expect(calls.every((c) => c.token === "test-token" && !c.url.search.includes("test-token"))).toBe(true);
  });

  it("최근 사건만 실패하면 나라 칠하기는 보여 주고 실패를 알린다", async () => {
    mockFetch((url) => (url.pathname.includes("organizedviolencecy") ? { body: page([cy(369, 90000)]) } : { status: 500 }));
    const res = await load();
    expect(res.countries.map((c) => c.code)).toEqual(["UA"]);
    expect(res.points).toEqual([]);
    expect(res.events.error).toMatch(/HTTP 500/);
    expect(res.events.byCountry).toBeNull(); // 0건과 구분
  });

  it("UCDP가 시간 안에 답하지 않으면 한국어로 알린다 (영어 'aborted due to timeout' 대신)", async () => {
    mockFetch((url) => {
      if (url.pathname.includes("organizedviolencecy")) return { body: page([cy(369, 90000)]) };
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    const res = await load();
    expect(res.countries.map((c) => c.code)).toEqual(["UA"]); // 나라 칠하기는 그대로
    expect(res.events.error).toMatch(/시간 초과/);
    expect(res.events.error).not.toMatch(/aborted/);
  });

  // 코드 검토(2026-11-29): 나라 자료(20~30초)를 다 받은 뒤에야 최근 사건(20~30초)을 받기 시작해 첫 로딩이 배포 함수 한도(60초)에
  // 걸렸고, 그때는 한국어 오류 대신 플랫폼의 시간 초과가 떴다. 둘을 동시에 시작하고, 요청 한 번의 대기는 한도보다 짧게 둔다.
  it("나라 자료와 최근 사건을 동시에 받기 시작한다", async () => {
    let eventsStarted = false;
    let countriesFinishedBeforeEvents = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname.includes("organizedviolencecy")) {
          // 최근 사건 요청이 시작될 때까지 기다린다 (차례로 받으면 끝내 시작되지 않으므로 잠시 뒤 포기)
          for (let i = 0; i < 50 && !eventsStarted; i++) await new Promise((r) => setTimeout(r, 2));
          countriesFinishedBeforeEvents = !eventsStarted;
          return new Response(JSON.stringify(page([cy(369, 90000)])), { status: 200 });
        }
        eventsStarted = true;
        return new Response(JSON.stringify(page([battle(1)])), { status: 200 });
      }),
    );
    const res = await load();
    expect(countriesFinishedBeforeEvents).toBe(false);
    expect(res.countries.map((c) => c.code)).toEqual(["UA"]);
    expect(res.points.length).toBe(1);
  });

  it("요청 한 번의 대기 시간은 배포 함수 한도(60초)보다 짧다 — 우리 한국어 오류가 먼저 뜨게", async () => {
    const svc = await import("@/lib/layers/conflicts-service");
    const route = await import("@/app/api/layers/conflicts/route");
    expect(svc.REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(route.maxDuration * 1000 - 8_000);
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
