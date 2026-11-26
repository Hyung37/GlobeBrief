import { describe, expect, it } from "vitest";
import {
  acdYearOf,
  clusterEvents,
  CONFLICT_EVENT_DAYS,
  gwToIso2,
  parseAcdWars,
  parseGedEvents,
  warCountries,
  type WarConflict,
} from "@/lib/layers/conflicts";

/** UCDP/PRIO Armed Conflict Dataset 26.1 한 줄 (설명서의 칸 이름 그대로) */
const acd = (o: Partial<Record<string, unknown>>) => ({
  conflict_id: 1,
  location: "Russia, Ukraine",
  side_a: "Government of Russia (Soviet Union)",
  side_a_2nd: "",
  side_b: "Government of Ukraine",
  side_b_2nd: "",
  incompatibility: 1,
  territory_name: "",
  year: 2025,
  intensity_level: 2,
  type_of_conflict: 2,
  gwno_loc: "365, 369",
  ...o,
});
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

describe("전쟁 고르기 (UCDP 기준: intensity_level 2 = 한 해 전투 사망 1,000명 이상)", () => {
  it("그 해의 전쟁만, 작은 분쟁(1)과 다른 해는 뺀다", () => {
    const res = parseAcdWars(
      envelope([
        acd({ conflict_id: 1 }),
        acd({ conflict_id: 2, location: "Sudan", side_a: "Government of Sudan", side_b: "RSF", type_of_conflict: 3, gwno_loc: "625", incompatibility: 2 }),
        acd({ conflict_id: 3, location: "Colombia", gwno_loc: "100", intensity_level: 1 }),
        acd({ conflict_id: 4, year: 2024 }),
      ]),
      2025,
    );
    expect(res.wars.map((w) => w.id)).toEqual([1, 2]);
    expect(res.wars[0]).toMatchObject({ countries: ["RU", "UA"], type: "interstate", sideA: "Government of Russia (Soviet Union)", sideB: "Government of Ukraine" });
    expect(res.wars[1]).toMatchObject({ countries: ["SD"], type: "intrastate" });
    expect(res.unmapped).toEqual([]);
  });
  it("숫자가 글자로 와도 읽고, 영토 분쟁이면 영토 이름을 붙인다", () => {
    const res = parseAcdWars(envelope([acd({ conflict_id: "7", year: "2025", intensity_level: "2", gwno_loc: "750", location: "India", territory_name: "Kashmir", type_of_conflict: "4" })]), 2025);
    expect(res.wars[0]).toMatchObject({ id: 7, countries: ["IN"], territory: "Kashmir", type: "internationalized" });
  });
  it("모르는 나라 번호는 칠하지 않고 따로 알린다", () => {
    const res = parseAcdWars(envelope([acd({ gwno_loc: "365, 1" })]), 2025);
    expect(res.wars[0].countries).toEqual(["RU"]);
    expect(res.unmapped).toEqual([1]);
  });
  it("모양이 다르면 오류 (빈 결과로 감추지 않음)", () => {
    expect(() => parseAcdWars({ data: [] }, 2025)).toThrow();
    expect(() => parseAcdWars(envelope([{ conflict_id: 1 }]), 2025)).toThrow();
  });
});

describe("나라별 전쟁 목록", () => {
  it("한 나라가 여러 전쟁에 걸리면 모두 모은다", () => {
    const wars: WarConflict[] = [
      { id: 1, location: "Russia, Ukraine", territory: null, sideA: "a", sideB: "b", type: "interstate", countries: ["RU", "UA"] },
      { id: 2, location: "Ukraine", territory: null, sideA: "c", sideB: "d", type: "intrastate", countries: ["UA"] },
    ];
    const m = warCountries(wars);
    expect(m.get("UA")).toEqual([1, 2]);
    expect(m.get("RU")).toEqual([1]);
  });
});

/** GED(후보판) 사건 한 줄 (API 문서 예시의 칸 이름 그대로) */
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
  ...o,
});

describe("최근 전투 지점 (GED 후보판)", () => {
  const today = new Date("2026-11-26T00:00:00Z");
  it(`국가가 관련된 전투(type 1) 중 전쟁인 분쟁만, 최근 ${CONFLICT_EVENT_DAYS}일만`, () => {
    const res = parseGedEvents(
      envelope([
        ged({ id: 1 }),
        ged({ id: 2, type_of_violence: 2 }), // 비국가 집단끼리
        ged({ id: 3, conflict_new_id: 99 }), // 전쟁 아님
        ged({ id: 4, date_end: "2026-05-01" }), // 오래됨
        ged({ id: 5, latitude: "47.1", longitude: "37.5", best: "3" }),
      ]),
      new Set([1]),
      today,
    );
    expect(res.map((e) => e.id)).toEqual([1, 5]);
    expect(res[1]).toMatchObject({ lat: 47.1, lng: 37.5, deaths: 3 });
  });
  it("좌표가 없거나 이상한 사건은 뺀다", () => {
    const res = parseGedEvents(envelope([ged({ latitude: null }), ged({ longitude: 400 })]), new Set([1]), today);
    expect(res).toEqual([]);
  });
  it("모양이 다르면 오류", () => {
    expect(() => parseGedEvents({ Result: "x" }, new Set([1]), today)).toThrow();
  });
});

describe("지점 묶기 (화면에 수천 개를 그리지 않게 1° 칸으로)", () => {
  it("같은 칸의 사건을 합치고 사망자·마지막 날짜를 모은다", () => {
    const pts = clusterEvents([
      { id: 1, conflictId: 1, conflictName: "Russia - Ukraine", lat: 48.2, lng: 37.1, deaths: 5, date: "2026-10-01" },
      { id: 2, conflictId: 1, conflictName: "Russia - Ukraine", lat: 48.7, lng: 37.9, deaths: 7, date: "2026-10-09" },
      { id: 3, conflictId: 2, conflictName: "Sudan - RSF", lat: 13.1, lng: 25.3, deaths: 40, date: "2026-09-20" },
    ]);
    expect(pts).toHaveLength(2);
    const ua = pts.find((p) => p.conflictNames.includes("Russia - Ukraine"))!;
    expect(ua).toMatchObject({ events: 2, deaths: 12, lastDate: "2026-10-09" });
    expect(ua.lat).toBeCloseTo(48.45);
    expect(ua.lng).toBeCloseTo(37.5);
    // 사망자가 많은 곳이 먼저
    expect(pts[0].deaths).toBe(40);
  });
});
