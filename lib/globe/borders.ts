// 촘촘한 국경(Natural Earth 1:5천만)을 지구본이 감당할 수 있게 다듬는다. 지구본 라이브러리는 다각형 조각마다
// 3D 물체를 따로 만들고 면을 삼각형으로 나누는데, 그대로 넣으면 화면이 10초 넘게 멈춘다. 그래서
//   1) 아주 작은 섬 조각은 뺀다 (나라의 가장 큰 땅은 크기와 상관없이 남긴다 — 싱가포르 같은 작은 나라도 보이게)
//   2) 날짜변경선(경도 ±180°)을 넘는 고리는 경도를 이어 쓴다 (러시아 본토가 +180 → -180으로 건너뛰면 면 나누기가 14초 걸린다)
//   3) 가까이 확대해야 겨우 보이는 굴곡(약 3km)은 줄인다
import type { MultiPolygon, Polygon, Position } from "geojson";

/** 이보다 작은 섬 조각은 그리지 않는다 (제주도 약 1,850km²는 남고 울릉도 약 73km²는 빠진다) */
export const MIN_ISLAND_KM2 = 1000;
/**
 * 국경 단순화 허용 오차(도). 0.03° ≈ 3km — 가장 가까이 확대해도 화면 1~2픽셀.
 * 0.02°는 소프트웨어 렌더링에서 화면이 더 오래 멈췄고, 0.04°는 남해안이 눈에 띄게 각졌다.
 */
export const SIMPLIFY_DEG = 0.03;

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** 경위도 고리의 지구 표면 넓이(km², 방향 무관). 구면 다각형 넓이 근사식 (Chamberlain & Duquette, 2007) */
export function ringAreaKm2(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += rad(x2 - x1) * (2 + Math.sin(rad(y1)) + Math.sin(rad(y2)));
  }
  return Math.abs((sum * R_KM * R_KM) / 2);
}

/** 여러 조각으로 된 나라에서 `minKm2`보다 작은 섬 조각을 뺀다. 가장 큰 조각은 항상 남긴다. */
export function dropTinyIslands<G extends Polygon | MultiPolygon>(geometry: G, minKm2 = MIN_ISLAND_KM2): G {
  if (geometry.type !== "MultiPolygon") return geometry;
  const areas = geometry.coordinates.map(([outer]) => ringAreaKm2(outer));
  const largest = areas.indexOf(Math.max(...areas));
  const kept = geometry.coordinates.filter((_, i) => i === largest || areas[i] >= minKm2);
  return kept.length === geometry.coordinates.length ? geometry : ({ ...geometry, coordinates: kept } as G);
}

/**
 * 이웃한 점 사이 경도가 180°보다 크게 뛰지 않도록 ±360°를 더해 잇는다 (지구 위 위치는 같다).
 * 남극처럼 극을 한 바퀴 감싸는 고리는 이으면 닫히지 않으므로 그대로 둔다.
 */
export function unwrapRing(ring: Position[]): Position[] {
  const out: Position[] = [ring[0]];
  let jumped = false;
  for (let i = 1; i < ring.length; i++) {
    let x = ring[i][0];
    const prev = out[i - 1][0];
    while (x - prev > 180) x -= 360;
    while (x - prev < -180) x += 360;
    if (x !== ring[i][0]) jumped = true;
    out.push(x === ring[i][0] ? ring[i] : [x, ring[i][1]]);
  }
  if (!jumped) return ring;
  return Math.abs(out[out.length - 1][0] - out[0][0]) < 1e-9 ? out : ring;
}

/** 더글러스-포이커 단순화(경위도 평면, 허용 오차 `tolDeg`). 닫힌 고리와 최소 4점은 유지한다. */
export function simplifyRing(ring: Position[], tolDeg = SIMPLIFY_DEG): Position[] {
  if (ring.length <= 4 || tolDeg <= 0) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack: [number, number][] = [[0, ring.length - 1]];
  const tol2 = tolDeg * tolDeg;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = ring[a];
    const dx = ring[b][0] - ax;
    const dy = ring[b][1] - ay;
    const len2 = dx * dx + dy * dy;
    let far = -1;
    let farD = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const ex = ax + t * dx - px;
      const ey = ay + t * dy - py;
      const d = ex * ex + ey * ey;
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    if (far >= 0 && farD > tol2) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

/** 지구본에 넣기 전 국경 다듬기: 작은 섬 빼기 → 고리마다 경도 잇기 → 단순화 */
export function prepareForGlobe<G extends Polygon | MultiPolygon>(geometry: G): G {
  const g = dropTinyIslands(geometry);
  const ring = (r: Position[]) => simplifyRing(unwrapRing(r));
  return (
    g.type === "Polygon"
      ? { ...g, coordinates: g.coordinates.map(ring) }
      : { ...g, coordinates: (g as MultiPolygon).coordinates.map((p) => p.map(ring)) }
  ) as G;
}
