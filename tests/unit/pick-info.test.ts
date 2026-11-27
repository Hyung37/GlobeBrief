import { describe, expect, it } from "vitest";
import {
  airlineOf,
  compass16,
  depthClass,
  feetFromM,
  flightCountryCode,
  knotsFromMs,
  magnitudeClass,
  MAG_SCALE,
  mmiInfo,
  orbitClass,
  orbitOf,
  satelliteKind,
} from "@/lib/layers/pick-info";

describe("지진 카드: USGS 구분 그대로", () => {
  it("규모 구분 (USGS: light 4–4.9, moderate 5–5.9, strong 6–6.9, major 7–7.9, great 8+)", () => {
    expect([4.5, 4.99, 5, 5.9, 6, 6.95, 7, 7.9, 8, 9.1].map(magnitudeClass)).toEqual([
      "light", "light", "moderate", "moderate", "strong", "strong", "major", "major", "great", "great",
    ]);
  });
  it("규모 눈금 범위는 4.5~9 (피드가 4.5 이상)", () => {
    expect(MAG_SCALE).toEqual({ min: 4.5, max: 9 });
  });
  it("깊이 구분 (USGS: 얕은 0–70km, 중간 70–300km, 깊은 300–700km)", () => {
    expect([0, 10, 69.9, 70, 299, 300, 650].map(depthClass)).toEqual(["shallow", "shallow", "shallow", "intermediate", "intermediate", "deep", "deep"]);
  });
  it("진도(MMI): 로마 숫자와 USGS 흔들림·피해 구분", () => {
    expect(mmiInfo(6.2)).toMatchObject({ roman: "VI", shaking: "strong", damage: "light" });
    expect(mmiInfo(7.5)).toMatchObject({ roman: "VIII", shaking: "severe", damage: "moderate-heavy" });
    expect(mmiInfo(3.1)).toMatchObject({ roman: "III", shaking: "weak", damage: "none" });
    expect(mmiInfo(11)).toMatchObject({ roman: "X+", shaking: "extreme", damage: "very-heavy" });
  });
});

describe("위성 카드: 궤도 자료(TLE)에서 계산", () => {
  // ISS 예시 TLE 2행 (기울기 51.64°, 하루 15.5바퀴)
  const issLine2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.50103472 44065";
  it("궤도 기울기·하루 바퀴 수·한 바퀴 시간", () => {
    const o = orbitOf(issLine2)!;
    expect(o.inclinationDeg).toBeCloseTo(51.6416, 4);
    expect(o.revsPerDay).toBeCloseTo(15.501, 3);
    expect(o.periodMin).toBeCloseTo(92.9, 1);
  });
  it("모양이 이상하면 null (지어내지 않음)", () => {
    expect(orbitOf("garbage")).toBeNull();
  });
  it("궤도 구분: 저궤도 < 2,000km, 정지궤도 35,786km ± 500km, 그 사이 중궤도, 그 위 고궤도", () => {
    expect([420, 1999, 2000, 20200, 35786, 35300, 36300, 40000].map(orbitClass)).toEqual(["leo", "leo", "meo", "meo", "geo", "geo", "high", "high"]);
  });
  it("종류: 우주정거장·우주망원경·정지궤도 기상위성·지구 관측 (모르면 null)", () => {
    expect(["ISS (ZARYA)", "CSS (TIANHE)", "HST", "GEO-KOMPSAT-2A", "KOMPSAT-3", "STARLINK-1007"].map(satelliteKind)).toEqual([
      "station", "station", "telescope", "weather-geo", "earth-observation", null,
    ]);
  });
});

describe("비행기 카드", () => {
  it("편명 앞 세 글자(ICAO 항공사 코드)로 항공사 — 표에 없으면 코드만", () => {
    expect(airlineOf("KAL017  ")).toMatchObject({ code: "KAL", ko: "대한항공", en: "Korean Air" });
    expect(airlineOf("AAR731")).toMatchObject({ code: "AAR", ko: "아시아나항공" });
    expect(airlineOf("XYZ123")).toEqual({ code: "XYZ", ko: null, en: null });
    expect(airlineOf("N12345")).toBeNull(); // 개인 비행기 등록번호 — 항공사 아님
    expect(airlineOf(null)).toBeNull();
  });
  it("16방위", () => {
    expect([0, 11, 12, 45, 90, 180, 247.5, 359].map((d) => compass16(d, "ko"))).toEqual(["북", "북", "북북동", "북동", "동", "남", "서남서", "북"]);
    expect(compass16(45, "en")).toBe("NE");
  });
  it("항공 단위: 피트·노트", () => {
    expect(Math.round(feetFromM(11278))).toBe(37001);
    expect(Math.round(knotsFromMs(251.4))).toBe(489);
  });
  it("OpenSky 등록 국가 이름 → 나라 코드 (정식 이름도). 모르면 null", () => {
    expect(["Republic of Korea", "South Korea", "United States", "Russian Federation", "Viet Nam", "Kingdom of the Netherlands", "Turkey", "Germany", "Atlantis"].map(flightCountryCode)).toEqual([
      "KR", "KR", "US", "RU", "VN", "NL", "TR", "DE", null,
    ]);
  });
});
