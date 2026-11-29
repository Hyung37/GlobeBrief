import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { createFlightLayer, flightAltitude, flightBasis, flightColorFor, flightScale, globeXYZ, pickFlightOnScreen, setFlightColor, setFlightHighlight, setFlightSelection, type FlightPoint } from "@/components/brief/flightsLayer";
import { TIER_STYLE } from "@/components/brief/conflictStyle";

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

describe("pickFlightOnScreen (마우스 아래 비행기 — 화면 픽셀 기준)", () => {
  const W = 800;
  const H = 600;
  const camera = new PerspectiveCamera(50, W / H, 0.1, 5000);
  camera.position.set(0, 0, 300); // 위도·경도 0 바로 위에서 지구 중심을 본다
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const flight = { id: "x", callsign: null, country: "", lat: 0, lng: 0, altM: null, speedMs: null, trackDeg: null, at: 0 };
  const at = (lat: number, lng: number, id = "x") => {
    const c = globeXYZ(lat, lng, 0.008, 100);
    return { flight: { ...flight, id }, lat, lng, x: c.x, y: c.y, z: c.z };
  };

  it("커서 바로 아래(화면 가운데) 비행기를 고른다", () => {
    expect(pickFlightOnScreen([at(0, 0)], camera, W, H, W / 2, H / 2, 12)?.flight.id).toBe("x");
  });

  it("허용 픽셀보다 멀면 null", () => {
    expect(pickFlightOnScreen([at(0, 0)], camera, W, H, W / 2 + 40, H / 2, 12)).toBeNull();
  });

  it("여러 대면 화면에서 가장 가까운 것", () => {
    const pts = [at(0, 0, "center"), at(0, 1.5, "east")];
    const east = pickFlightOnScreen(pts, camera, W, H, W, H / 2, 10_000);
    expect(pickFlightOnScreen(pts, camera, W, H, W / 2 + 1, H / 2, 12)?.flight.id).toBe("center");
    expect(east?.flight.id).toBe("east");
  });

  it("미리 곱한 보기×투영 행렬로 찾아도 점마다 project()한 결과와 같다 (최적화 확인)", () => {
    const cam2 = new PerspectiveCamera(40, W / H, 0.1, 5000);
    cam2.position.set(120, 150, 210);
    cam2.lookAt(0, 0, 0);
    cam2.updateMatrixWorld();
    const pts = [[37.5, 127], [10, 60], [-20, 140], [55, 20], [0, 100]].map(([la, ln], i) => at(la, ln, `p${i}`));
    for (const p of pts) {
      const s = new Vector3(p.x, p.y, p.z).project(cam2);
      const sx = ((s.x + 1) / 2) * W;
      const sy = ((1 - s.y) / 2) * H;
      const visible = p.x * (cam2.position.x - p.x) + p.y * (cam2.position.y - p.y) + p.z * (cam2.position.z - p.z) > 0;
      expect(pickFlightOnScreen(pts, cam2, W, H, sx, sy, 0.5)?.flight.id ?? null, p.flight.id).toBe(visible ? p.flight.id : null);
    }
  });

  it("지구 뒤편 비행기는 화면에 겹쳐 보여도 고르지 않는다", () => {
    expect(pickFlightOnScreen([at(0, 180)], camera, W, H, W / 2, H / 2, 12)).toBeNull();
  });
});

describe("비행기 색 (분쟁·폭력 레이어와 겹치지 않게)", () => {
  it("평소 주황, 분쟁 레이어가 켜지면 나라 단계 색(노랑·주황·빨강)과 다른 색", () => {
    expect(flightColorFor(false)).toBe("#fbbf24");
    const swatches = Object.values(TIER_STYLE).map((t) => t.swatch);
    expect(swatches).not.toContain(flightColorFor(true));
    expect(flightColorFor(true)).not.toBe(flightColorFor(false));
  });
  it("모든 비행기 색을 한 번에 바꾼다", () => {
    const layer = createFlightLayer(100);
    setFlightColor(layer, flightColorFor(true));
    expect(`#${(layer.mesh.material as unknown as { color: { getHexString(): string } }).color.getHexString()}`).toBe(flightColorFor(true));
  });
});

describe("비행기 강조: 마우스를 올린 것과 고른 것은 따로 (2026-11-29 리뷰)", () => {
  const pt = (id: string, lng: number): FlightPoint => {
    const p = globeXYZ(30, lng, 0.02, 100);
    return { flight: { id, callsign: null, country: "", lat: 30, lng, altM: 10000, speedMs: 200, trackDeg: 90, at: 0 }, lat: 30, lng, x: p.x, y: p.y, z: p.z, trackDeg: 90 };
  };
  it("다른 비행기에 마우스를 올려도 고른 비행기 고리는 남고, 마우스를 떼면 마우스 강조만 꺼진다", () => {
    const layer = createFlightLayer(100);
    setFlightSelection(layer, pt("sel", 120), 1);
    setFlightHighlight(layer, pt("hover", 121), 1);
    expect(layer.selection.visible).toBe(true);
    expect(layer.highlight.visible).toBe(true);
    setFlightHighlight(layer, null, 1);
    expect(layer.highlight.visible).toBe(false);
    expect(layer.selection.visible).toBe(true);
    setFlightSelection(layer, null, 1); // 카드를 닫으면
    expect(layer.selection.visible).toBe(false);
  });
});
