import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { flightAltitude, flightBasis, flightScale, globeXYZ } from "@/components/brief/flightsLayer";

const v = (o: { x: number; y: number; z: number }) => new Vector3(o.x, o.y, o.z);

describe("globeXYZ (지구본 좌표 — three-globe와 같은 규칙)", () => {
  it("북극은 +Y, 위도·경도 0은 +Z, 동경 90°는 +X", () => {
    expect(v(globeXYZ(90, 0, 0, 100)).distanceTo(new Vector3(0, 100, 0))).toBeLessThan(1e-9);
    expect(v(globeXYZ(0, 0, 0, 100)).distanceTo(new Vector3(0, 0, 100))).toBeLessThan(1e-9);
    expect(v(globeXYZ(0, 90, 0, 100)).distanceTo(new Vector3(100, 0, 0))).toBeLessThan(1e-9);
    expect(v(globeXYZ(0, 0, 0.1, 100)).length()).toBeCloseTo(110, 9);
  });
});

describe("flightBasis (비행기 모형 방향)", () => {
  it("위도·경도 0에서 방향 0°는 북쪽(+Y), 90°는 동쪽(+X)으로 기수가 향한다", () => {
    const n = flightBasis(0, 0, 0);
    expect(n.forward.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-9);
    expect(n.up.distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-9);
    const e = flightBasis(0, 0, 90);
    expect(e.forward.distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-9);
  });

  it("기수·날개·위쪽이 서로 수직인 오른손 좌표계 (모형이 뒤집히거나 찌그러지지 않게)", () => {
    for (const [lat, lng, trk] of [[37.5, 127, 45], [-33, 151, 270], [89.99, 10, 180], [-89.99, -60, 0]]) {
      const b = flightBasis(lat, lng, trk);
      expect(b.forward.dot(b.up)).toBeCloseTo(0, 9);
      expect(b.right.dot(b.up)).toBeCloseTo(0, 9);
      expect(b.right.dot(b.forward)).toBeCloseTo(0, 9);
      expect(new Vector3().crossVectors(b.right, b.forward).distanceTo(b.up)).toBeLessThan(1e-9);
      // 위쪽은 지구 중심에서 바깥 방향
      expect(b.up.distanceTo(v(globeXYZ(lat, lng, 0, 1)))).toBeLessThan(1e-9);
    }
  });
});

describe("표시 크기·높이", () => {
  it("멀리서 볼수록 크게(화면에서 보이게), 정해진 범위 안", () => {
    expect(flightScale(2.2)).toBeGreaterThan(flightScale(0.35));
    expect(flightScale(100)).toBeLessThanOrEqual(1.6);
    expect(flightScale(0)).toBeGreaterThan(0);
  });

  it("높이 순서가 유지되고, 고도를 모르면 순항 고도로 그린다. 구름(0.006)보다 위", () => {
    expect(flightAltitude(12_000)).toBeGreaterThan(flightAltitude(3_000));
    expect(flightAltitude(null)).toBe(flightAltitude(10_000));
    expect(flightAltitude(0)).toBeGreaterThan(0.006);
  });
});
