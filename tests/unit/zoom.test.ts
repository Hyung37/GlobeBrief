import { describe, expect, it } from "vitest";
import { focusAltitude, MAX_ALTITUDE, MIN_ALTITUDE } from "@/lib/globe/zoom";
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
