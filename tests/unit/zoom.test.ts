import { describe, expect, it } from "vitest";
import { focusAltitude, HOME_ALTITUDE, homeAltitude, MAX_ALTITUDE, MIN_ALTITUDE } from "@/lib/globe/zoom";
import { COUNTRY_BY_CODE } from "@/lib/countries";

const alt = (code: string) => focusAltitude(COUNTRY_BY_CODE.get(code)!.radius_deg);

describe("country focus zoom", () => {
  it("smaller countries zoom in further (lower altitude)", () => {
    expect(alt("KR")).toBeLessThan(alt("JP"));
    expect(alt("JP")).toBeLessThan(alt("US"));
    expect(alt("US")).toBeLessThan(alt("RU") + 1e-9);
  });

  it("is monotonic and clamped", () => {
    let prev = 0;
    for (let r = 0; r <= 60; r += 0.5) {
      const a = focusAltitude(r);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeGreaterThanOrEqual(MIN_ALTITUDE);
      expect(a).toBeLessThanOrEqual(MAX_ALTITUDE);
      prev = a;
    }
  });

  it("narrow screens pull back", () => {
    expect(focusAltitude(5, { narrow: true })).toBeGreaterThan(focusAltitude(5));
  });

  it("focus point uses the main landmass (US not pulled toward Alaska)", () => {
    const [lat, lng] = COUNTRY_BY_CODE.get("US")!.centroid;
    expect(lat).toBeGreaterThan(35);
    expect(lat).toBeLessThan(45);
    expect(lng).toBeGreaterThan(-105);
    expect(lng).toBeLessThan(-90);
  });
});

describe("start (whole-globe) zoom", () => {
  // 카메라 세로 시야각 50°. 지구(대기 포함 약 1.12배)가 가로·세로 모두 화면 안에 들어오는지
  const fits = (aspect: number) => {
    const halfFov = Math.atan(Math.tan((25 * Math.PI) / 180) * Math.min(1, aspect));
    return Math.asin(1.12 / (1 + homeAltitude(aspect))) <= halfFov + 1e-9;
  };

  it("wide or square areas keep the usual start altitude", () => {
    expect(homeAltitude(1)).toBe(HOME_ALTITUDE);
    expect(homeAltitude(1440 / 900)).toBe(HOME_ALTITUDE);
  });

  it("narrow (phone) areas pull back so the whole globe fits", () => {
    expect(homeAltitude(328 / 530)).toBeGreaterThan(HOME_ALTITUDE);
    expect(homeAltitude(390 / 844)).toBeGreaterThan(homeAltitude(328 / 530));
  });

  it("the whole globe fits for any common aspect ratio", () => {
    for (const a of [0.4, 0.46, 0.62, 0.8, 1, 1.3, 1.78, 2.4]) expect(fits(a), `aspect ${a}`).toBe(true);
  });
});
