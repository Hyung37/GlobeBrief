import { describe, expect, it } from "vitest";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { MultiPolygon, Polygon, Position } from "geojson";
import topo50 from "world-atlas/countries-50m.json";
import { MIN_ISLAND_KM2, SIMPLIFY_DEG, dropTinyIslands, prepareForGlobe, ringAreaKm2, simplifyRing, unwrapRing } from "@/lib/globe/borders";

const t = topo50 as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const fc = feature(t, t.objects.countries);
const byName = (name: string) => fc.features.find((f) => f.properties.name === name)!;
const parts = (g: Polygon | MultiPolygon) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
/** 점(경도, 위도)이 들어 있는 조각이 남았는지 — 조각 바깥 테두리의 경위도 범위로 판단 */
const hasPartAround = (g: Polygon | MultiPolygon, lng: number, lat: number) =>
  parts(g).some(([outer]) => {
    const xs = outer.map((p) => p[0]);
    const ys = outer.map((p) => p[1]);
    return Math.min(...xs) <= lng && lng <= Math.max(...xs) && Math.min(...ys) <= lat && lat <= Math.max(...ys);
  });

describe("ringAreaKm2 (구면 넓이)", () => {
  it("적도의 경위도 1°×1° 칸은 약 12,360km²", () => {
    const ring: Position[] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    expect(ringAreaKm2(ring)).toBeGreaterThan(12_200);
    expect(ringAreaKm2(ring)).toBeLessThan(12_500);
  });

  it("고리 방향과 상관없이 양수", () => {
    const ring: Position[] = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];
    expect(ringAreaKm2(ring)).toBeGreaterThan(12_200);
  });
});

describe("dropTinyIslands (1:5천만 국경에서 아주 작은 섬만 뺀다)", () => {
  it(`한국: 본토·제주도(약 1,850km²)는 남고, ${MIN_ISLAND_KM2}km²보다 작은 울릉도는 빠진다`, () => {
    const kr = byName("South Korea").geometry as MultiPolygon;
    const out = dropTinyIslands(kr) as MultiPolygon;
    expect(hasPartAround(out, 127.5, 36.5)).toBe(true); // 본토
    expect(hasPartAround(out, 126.55, 33.38)).toBe(true); // 제주도
    expect(hasPartAround(kr, 130.86, 37.5)).toBe(true); // 원본에는 울릉도가 있다
    expect(hasPartAround(out, 130.86, 37.5)).toBe(false);
    expect(parts(out).length).toBeLessThan(parts(kr).length);
  });

  it("작은 나라(싱가포르)도 가장 큰 땅 하나는 남긴다", () => {
    const sg = byName("Singapore").geometry as Polygon | MultiPolygon;
    expect(parts(dropTinyIslands(sg)).length).toBeGreaterThanOrEqual(1);
  });

  it("하나뿐인 다각형은 그대로 (같은 객체)", () => {
    const poly = fc.features.find((f) => f.geometry.type === "Polygon")!.geometry as Polygon;
    expect(dropTinyIslands(poly)).toBe(poly);
  });

  it("전체 조각 수가 지구본이 감당할 만큼 줄어든다 (1,616 → 600개 미만), 나라 수는 그대로", () => {
    const before = fc.features.reduce((n, f) => n + parts(f.geometry as Polygon | MultiPolygon).length, 0);
    const after = fc.features.reduce((n, f) => n + parts(dropTinyIslands(f.geometry as Polygon | MultiPolygon)).length, 0);
    expect(before).toBe(1616);
    expect(after).toBeLessThan(600);
    expect(fc.features.every((f) => parts(dropTinyIslands(f.geometry as Polygon | MultiPolygon)).length >= 1)).toBe(true);
  });
});

const maxJump = (ring: Position[]) => Math.max(...ring.slice(1).map((p, i) => Math.abs(p[0] - ring[i][0])));
const pointCount = (g: Polygon | MultiPolygon) => parts(g).reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0);

describe("unwrapRing (날짜변경선을 넘는 고리)", () => {
  it("러시아 본토: 경도가 +180 → -180으로 건너뛰지 않게 이어지고, 고리는 닫혀 있다", () => {
    const ru = byName("Russia").geometry as MultiPolygon;
    const main = ru.coordinates.reduce((a, b) => (b[0].length > a[0].length ? b : a))[0];
    expect(maxJump(main)).toBeGreaterThan(180); // 원본은 건너뛴다
    const out = unwrapRing(main);
    expect(maxJump(out)).toBeLessThanOrEqual(180);
    expect(out[0]).toEqual(out[out.length - 1]);
    expect(out.length).toBe(main.length);
  });

  it("남극처럼 극을 감싸는 고리는 이으면 닫히지 않으므로 그대로 둔다", () => {
    const aq = byName("Antarctica").geometry as Polygon | MultiPolygon;
    const ring = parts(aq).reduce((a, b) => (b[0].length > a[0].length ? b : a))[0];
    expect(unwrapRing(ring)).toBe(ring);
  });

  it("넘지 않는 고리는 같은 객체를 돌려준다", () => {
    const ring: Position[] = [[10, 10], [20, 10], [20, 20], [10, 10]];
    expect(unwrapRing(ring)).toBe(ring);
  });
});

describe("simplifyRing (화면에 안 보이는 굴곡 줄이기)", () => {
  it("직선 위의 점은 빼고, 허용 오차보다 큰 굴곡은 남긴다", () => {
    const ring: Position[] = [[0, 0], [1, 0.001], [2, 0], [2, 2], [1, 2.5], [0, 2], [0, 0]];
    const out = simplifyRing(ring, 0.02);
    expect(out).not.toContainEqual([1, 0.001]);
    expect(out).toContainEqual([1, 2.5]);
    expect(out[0]).toEqual(out[out.length - 1]);
  });

  it("남은 고리에서 원래 점까지 거리가 허용 오차를 넘지 않는다 (한국 본토)", () => {
    const kr = byName("South Korea").geometry as MultiPolygon;
    const main = kr.coordinates.reduce((a, b) => (b[0].length > a[0].length ? b : a))[0];
    const out = simplifyRing(main);
    expect(out.length).toBeLessThan(main.length);
    const distToSeg = (p: Position, a: Position, b: Position) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
    };
    const worst = Math.max(...main.map((p) => Math.min(...out.slice(1).map((q, i) => distToSeg(p, out[i], q)))));
    expect(worst).toBeLessThanOrEqual(SIMPLIFY_DEG + 1e-9);
  });
});

describe("prepareForGlobe (지구본에 넣는 국경 전체)", () => {
  it("1:5천만 241개 나라를 모두 남기면서 점 수를 1:1억1천만의 약 5배 이하로 줄인다", () => {
    const geoms = fc.features.map((f) => prepareForGlobe(f.geometry as Polygon | MultiPolygon));
    expect(geoms).toHaveLength(241);
    expect(geoms.every((g) => parts(g).length >= 1)).toBe(true);
    const total = geoms.reduce((n, g) => n + pointCount(g), 0);
    expect(total).toBeLessThan(50_000); // 원본 약 99,500점, 1:1억1천만 약 10,400점
    // 날짜변경선을 건너뛰는 고리가 없다 (남극처럼 극을 감싸는 고리는 제외)
    const aq = byName("Antarctica");
    for (const [i, g] of geoms.entries()) {
      if (fc.features[i] === aq) continue;
      for (const p of parts(g)) for (const r of p) expect(maxJump(r)).toBeLessThanOrEqual(180);
    }
  });
});

describe("public/data/countries-globe.json (지구본이 받는 국경 파일)", () => {
  // 규칙(lib/globe/borders.ts)을 바꾸고 `npx tsx scripts/build-globe-borders.ts`를 다시 돌리지 않으면 실패한다
  it("1:5천만 원본을 prepareForGlobe로 다듬은 결과와 같다 (좌표는 0.001° 반올림)", async () => {
    const fs = await import("node:fs");
    const file = JSON.parse(fs.readFileSync("public/data/countries-globe.json", "utf8")) as {
      features: { id?: string; properties: { name: string }; geometry: Polygon | MultiPolygon }[];
    };
    expect(file.features).toHaveLength(fc.features.length);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    file.features.forEach((f, i) => {
      const src = fc.features[i];
      expect(f.id).toBe(src.id);
      expect(f.properties.name).toBe(src.properties.name);
      const want = prepareForGlobe(src.geometry as Polygon | MultiPolygon);
      expect(f.geometry.type).toBe(want.type);
      expect(pointCount(f.geometry)).toBe(pointCount(want));
      const first = parts(want)[0][0][0];
      expect(parts(f.geometry)[0][0][0]).toEqual([round(first[0]), round(first[1])]);
    });
  });
});
