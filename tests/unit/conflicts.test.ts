import { describe, expect, it } from "vitest";
import {
  acdYearOf,
  clusterEvents,
  CONFLICT_EVENT_DAYS,
  countEventsByCountry,
  DEATH_TIERS,
  violenceBreakdown,
  gwToIso2,
  isMappable,
  parseCountryYear,
  parseGedEvents,
  tierOf,
  type ConflictEvent,
} from "@/lib/layers/conflicts";

const envelope = (rows: unknown[]) => ({ TotalCount: rows.length, TotalPages: 1, PreviousPageUrl: "", NextPageUrl: "", Result: rows });

describe("Gleditsch–Ward 번호 → 나라 코드", () => {
  it("설명서 부록의 현재 나라", () => {
    expect(gwToIso2(2)).toBe("US");
    expect(gwToIso2(365)).toBe("RU");
    expect(gwToIso2(369)).toBe("UA");
    expect(gwToIso2(625)).toBe("SD");
    expect(gwToIso2(626)).toBe("SS");
    expect(gwToIso2(666)).toBe("IL");
    expect(gwToIso2(732)).toBe("KR");
    expect(gwToIso2(731)).toBe("KP");
    expect(gwToIso2(775)).toBe("MM");
    expect(gwToIso2(490)).toBe("CD");
    expect(gwToIso2(484)).toBe("CG");
  });
  it("ISO 숫자 코드와 다르다 (예: GW 260 = 독일, ISO 숫자 276)", () => {
    expect(gwToIso2(260)).toBe("DE");
    expect(gwToIso2(678)).toBe("YE");
    expect(gwToIso2(816)).toBe("VN");
  });
  it("모르는 번호는 null (지어내지 않는다)", () => {
    expect(gwToIso2(1)).toBeNull();
    expect(gwToIso2(999)).toBeNull();
  });
});

describe("판 번호 → 자료 연도", () => {
  it("26.1판은 2025년까지 (설명서: 1946–2025)", () => {
    expect(acdYearOf("26.1")).toBe(2025);
    expect(acdYearOf("25.1")).toBe(2024);
  });
  it("형식이 다르면 오류", () => {
    expect(() => acdYearOf("latest")).toThrow();
  });
});

describe("사망자 규모 단계 (GlobeBrief가 정한 구간: 25 · 100 · 1,000 · 10,000)", () => {
  it("구간 경계", () => {
    expect(DEATH_TIERS).toEqual([25, 100, 1000, 10000]);
    expect([0, 24, 25, 99, 100, 999, 1000, 9999, 10000, 90345].map(tierOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

/** UCDP Country-Year Dataset on Organized Violence 26.1 한 줄 (실제 응답의 칸 이름) */
const cy = (o: Partial<Record<string, unknown>>) => ({
  country: "Ukraine",
  country_id: 369,
  year: 2025,
  sb_total_deaths_best: 90000,
  ns_total_deaths_best: 0,
  os_total_deaths_best: 345,
  sb_dyad_names: "Government of Russia (Soviet Union) - Government of Ukraine",
  ns_dyad_names: "NO_DYAD",
  os_dyad_names: "Government of Russia (Soviet Union) - Civilians",
  ...o,
});

describe("나라별 연간 폭력 (국가 분쟁 + 무장 단체끼리 + 민간인 대상, 모두 합쳐 단계)", () => {
  it("세 종류 사망자를 합쳐 단계를 정하고, 25명 미만 나라는 칠하지 않는다", () => {
    const res = parseCountryYear(
      envelope([
        cy({}),
        cy({ country: "Mexico", country_id: 70, sb_total_deaths_best: 0, ns_total_deaths_best: "7800", os_total_deaths_best: 104, sb_dyad_names: "NO_DYAD", ns_dyad_names: "CJNG - Sinaloa Cartel; CJNG - Carteles Unidos", os_dyad_names: "CJNG - Civilians" }),
        cy({ country: "Ghana", country_id: 452, sb_total_deaths_best: 0, ns_total_deaths_best: 98, os_total_deaths_best: 0 }),
        cy({ country: "Peru", country_id: 135, sb_total_deaths_best: 3, ns_total_deaths_best: 10, os_total_deaths_best: 0 }), // 13명 → 빠짐
        cy({ year: 2024 }), // 다른 해 → 빠짐
      ]),
      2025,
    );
    expect(res.countries.map((c) => [c.code, c.tier])).toEqual([
      ["UA", 4],
      ["MX", 3],
      ["GH", 1],
    ]);
    expect(res.countries[0].deaths).toEqual({ state: 90000, nonstate: 0, onesided: 345, total: 90345 });
    expect(res.countries[1].names).toEqual({ state: [], nonstate: ["CJNG - Sinaloa Cartel", "CJNG - Carteles Unidos"], onesided: ["CJNG - Civilians"] });
    expect(res.unmapped).toEqual([]);
  });
  it("모르는 나라 번호는 칠하지 않고 따로 알린다", () => {
    expect(parseCountryYear(envelope([cy({ country_id: 1 })]), 2025)).toEqual({ countries: [], unmapped: [1] });
  });
  it("모양이 다르면 오류 (빈 지도로 감추지 않음)", () => {
    expect(() => parseCountryYear({ data: [] }, 2025)).toThrow();
    expect(() => parseCountryYear(envelope([{ country: "x" }]), 2025)).toThrow();
  });
});

/** GED(후보판) 사건 한 줄 (실제 응답의 칸 이름) */
const ged = (o: Partial<Record<string, unknown>>) => ({
  id: 100,
  type_of_violence: 1,
  conflict_new_id: 1,
  conflict_name: "Russia - Ukraine",
  country: "Ukraine",
  country_id: 369,
  latitude: 48.5,
  longitude: 37.9,
  date_start: "2026-10-01",
  date_end: "2026-10-02",
  best: 12,
  where_prec: 1,
  ...o,
});

describe("최근 사건 (GED 후보판) — 세 종류 모두", () => {
  const today = new Date("2026-11-26T00:00:00Z");
  it(`종류(국가 분쟁·무장 단체끼리·민간인 대상)를 붙이고, 최근 ${CONFLICT_EVENT_DAYS}일만`, () => {
    const res = parseGedEvents(
      envelope([
        ged({ id: 1 }),
        ged({ id: 2, type_of_violence: 2, conflict_name: "CJNG - Sinaloa Cartel" }),
        ged({ id: 3, type_of_violence: "3" }),
        ged({ id: 4, date_end: "2026-05-01" }), // 오래됨
        ged({ id: 5, type_of_violence: 9 }), // 모르는 종류
        ged({ id: 6, latitude: "47.1", longitude: "37.5", best: "3" }),
      ]),
      today,
    );
    expect(res.map((e) => [e.id, e.violence])).toEqual([
      [1, "state"],
      [2, "nonstate"],
      [3, "onesided"],
      [6, "state"],
    ]);
    expect(res[3]).toMatchObject({ lat: 47.1, lng: 37.5, deaths: 3, wherePrec: 1 });
  });
  it("사건이 일어난 나라(country_id, Gleditsch–Ward)를 나라 코드로 붙인다. 모르는 번호는 null", () => {
    const res = parseGedEvents(envelope([ged({ id: 1 }), ged({ id: 2, country_id: "625" }), ged({ id: 3, country_id: 1 }), ged({ id: 4, country_id: null })]), today);
    expect(res.map((e) => e.country)).toEqual(["UA", "SD", null, null]);
  });
  it("좌표가 없거나 이상한 사건은 뺀다", () => {
    expect(parseGedEvents(envelope([ged({ latitude: null }), ged({ longitude: 400 })]), today)).toEqual([]);
  });
  it("사건 번호가 없는 줄은 뺀다 (번호로 겹침을 지우므로 — 예전엔 모두 0이 되어 하나만 남았다)", () => {
    expect(parseGedEvents(envelope([ged({ id: null }), ged({ id: 7 })]), today).map((e) => e.id)).toEqual([7]);
  });
  it("위치가 나라 단위로만 알려진 사건(where_prec 6 이상)은 지도에 점으로 그리지 않는다 (나라 한가운데에 큰 점이 찍혀 오해를 부름)", () => {
    // 실제 26.0.10판: "Russia - Ukraine" 10월 한 달을 나라 단위로 묶은 사망 5,640명 기록이 있었다
    const evs = parseGedEvents(
      envelope([ged({ id: 1, where_prec: 1 }), ged({ id: 2, where_prec: "5" }), ged({ id: 3, where_prec: 6, best: 5640 }), ged({ id: 4, where_prec: 7 }), ged({ id: 5, where_prec: null })]),
      today,
    );
    expect(evs.map(isMappable)).toEqual([true, true, false, false, false]);
  });
  it("모양이 다르면 오류", () => {
    expect(() => parseGedEvents({ Result: "x" }, today)).toThrow();
  });
});

describe("지점 묶기 (1° 칸 × 종류별 — 종류마다 색이 달라 따로 묶는다)", () => {
  const ev = (o: Partial<ConflictEvent>): ConflictEvent => ({ id: 1, conflictId: 1, conflictName: "Russia - Ukraine", country: "UA", lat: 48.2, lng: 37.1, deaths: 5, date: "2026-10-01", wherePrec: 1, violence: "state", ...o });
  it("같은 칸·같은 종류를 합치고 사망자·마지막 날짜를 모은다. 사망자가 많은 곳이 먼저", () => {
    const pts = clusterEvents([
      ev({ id: 1 }),
      ev({ id: 2, lat: 48.7, lng: 37.9, deaths: 7, date: "2026-10-09" }),
      ev({ id: 3, lat: 48.5, lng: 37.5, deaths: 2, violence: "onesided", conflictName: "Government of Russia - Civilians" }),
      ev({ id: 4, conflictName: "Sudan - RSF", lat: 13.1, lng: 25.3, deaths: 40, date: "2026-09-20" }),
    ]);
    expect(pts).toHaveLength(3);
    const ua = pts.find((p) => p.violence === "state" && p.conflictNames.includes("Russia - Ukraine") && p.lat > 40)!;
    expect(ua).toMatchObject({ events: 2, deaths: 12, lastDate: "2026-10-09" });
    expect(ua.lat).toBeCloseTo(48.45);
    expect(ua.lng).toBeCloseTo(37.5);
    expect(pts.find((p) => p.violence === "onesided")).toMatchObject({ events: 1, deaths: 2 });
    expect(pts[0].deaths).toBe(40);
  });
});

describe("나라별 최근 사건 수 (분쟁 카드의 '최근 90일' 줄)", () => {
  const ev = (o: Partial<ConflictEvent>): ConflictEvent => ({ id: 1, conflictId: 1, conflictName: "x", country: "UA", lat: 48, lng: 37, deaths: 5, date: "2026-10-01", wherePrec: 1, violence: "state", ...o });
  it("나라마다 사건 수·사망자를 센다. 위치가 나라 단위로만 알려진 사건도 그 나라 사건이므로 센다. 나라를 모르는 사건은 뺀다", () => {
    expect(
      countEventsByCountry([ev({}), ev({ id: 2, deaths: 7, wherePrec: 6 }), ev({ id: 3, country: "SD", deaths: 40 }), ev({ id: 4, country: null, deaths: 99 })]),
    ).toEqual({ UA: { count: 2, deaths: 12 }, SD: { count: 1, deaths: 40 } });
  });
});

describe("나라 카드의 종류별 나눔 (말풍선·고정 카드가 같이 씀)", () => {
  const v = {
    code: "SD",
    tier: 4 as const,
    deaths: { state: 6000, nonstate: 3000, onesided: 1000, total: 10000 },
    names: { state: ["Government of Sudan - RSF"], nonstate: ["RSF - SPLM-N", "A - B", "C - D", "E - F"], onesided: [] },
  };
  it("종류 순서는 범례와 같고, 비율(합 1)과 분쟁 이름(2개까지 + 나머지 수)을 준다", () => {
    expect(violenceBreakdown(v)).toEqual([
      { type: "state", deaths: 6000, share: 0.6, names: ["Government of Sudan - RSF"], more: 0 },
      { type: "nonstate", deaths: 3000, share: 0.3, names: ["RSF - SPLM-N", "A - B"], more: 2 },
      { type: "onesided", deaths: 1000, share: 0.1, names: [], more: 0 },
    ]);
  });
  it("사망자가 0명인 종류는 줄을 만들지 않는다", () => {
    const r = violenceBreakdown({ ...v, deaths: { state: 0, nonstate: 98, onesided: 0, total: 98 } });
    expect(r.map((x) => [x.type, x.share])).toEqual([["nonstate", 1]]);
  });
});
