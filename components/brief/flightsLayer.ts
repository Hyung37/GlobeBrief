// 비행기 레이어 그리기: 수천 대를 하나의 InstancedMesh(같은 모양을 한 번에 그림)로 그리고,
// 1초마다 예측 위치·진행 방향으로 각 기체의 위치·회전만 바꾼다. 비행기마다 3D 물체를 따로 만들면 화면이 멈춘다.
import { DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, RingGeometry, Shape, ShapeGeometry, Sphere, Vector3, type Camera } from "three";
import { projectFlight, type Flight } from "@/lib/layers/flights";

/** 한 번에 그릴 수 있는 최대 비행기 수 (전 세계 떠 있는 비행기는 보통 5천~1만 대) */
export const MAX_FLIGHTS = 20_000;
/** 비행기 색: 평소 주황(호박색). 분쟁·폭력 레이어가 켜지면 나라 색(노랑·주황 단계)과 헷갈리지 않게 연한 파랑 */
export const FLIGHT_COLOR = "#fbbf24";
export const FLIGHT_COLOR_ON_CONFLICTS = "#93c5fd";
export const flightColorFor = (conflictsOn: boolean) => (conflictsOn ? FLIGHT_COLOR_ON_CONFLICTS : FLIGHT_COLOR);
/** 강조: 흰 기체 + 고리, 이만큼 크게. 마우스를 올린 비행기는 옅은 고리, 고른 비행기는 진한 하늘색 고리(위성과 같은 규칙) */
const HOVER_RING = "#e0f2fe";
const SELECTED_RING = "#38bdf8";
const HIGHLIGHT_SCALE = 1.9;

/**
 * 위도·경도·높이(지구 반지름 = 1) → 지구본 좌표. three-globe와 같은 규칙(북극 +Y, 위도·경도 0 = +Z, 동경 90° = +X).
 * 지구본 라이브러리의 getCoords와 같은 값을 직접 계산해 비행기마다 함수를 부르지 않는다.
 */
export function globeXYZ(lat: number, lng: number, alt: number, radius: number) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((90 - lng) * Math.PI) / 180;
  const r = radius * (1 + alt);
  return { x: r * Math.sin(phi) * Math.cos(theta), y: r * Math.cos(phi), z: r * Math.sin(phi) * Math.sin(theta) };
}

/**
 * 그 자리에서 비행기 모형의 방향: up = 지구 바깥, forward = 진행 방향(북쪽 0° 시계 방향), right = 오른쪽 날개.
 * 모형은 기수가 +Y, 오른쪽 날개가 +X, 위가 +Z인 납작한 모양이라 이 세 축을 그대로 회전으로 쓴다.
 */
// 1초마다 비행기 수천 대에 쓰는 임시 벡터 (매번 새로 만들지 않는다)
const north = new Vector3();
const east = new Vector3();

export function flightBasis(lat: number, lng: number, trackDeg: number, out?: { up: Vector3; forward: Vector3; right: Vector3 }) {
  const b = out ?? { up: new Vector3(), forward: new Vector3(), right: new Vector3() };
  const p = globeXYZ(lat, lng, 0, 1);
  b.up.set(p.x, p.y, p.z).normalize();
  // 북쪽 = 북극 방향(+Y)을 그 자리 지면에 눕힌 것. 극 바로 위에서는 정해지지 않으므로 +Z를 대신 쓴다
  north.set(0, 1, 0).addScaledVector(b.up, -b.up.y);
  if (north.lengthSq() < 1e-12) north.set(0, 0, 1).addScaledVector(b.up, -b.up.z);
  north.normalize();
  east.crossVectors(north, b.up);
  const t = (trackDeg * Math.PI) / 180;
  b.forward.copy(north).multiplyScalar(Math.cos(t)).addScaledVector(east, Math.sin(t)).normalize();
  b.right.crossVectors(b.forward, b.up).normalize();
  return b;
}

/** 모형 크기(지구 반지름 100 기준 길이). 멀리서도 점처럼 보이고, 가까이 가면 너무 크지 않게 */
export function flightScale(cameraAlt: number): number {
  return Math.min(1.6, 0.25 + 0.5 * Math.max(0, cameraAlt));
}

/** 표시 높이(지구 반지름 = 1): 구름(0.006) 위에 띄우고, 실제 고도 순서는 유지한다. 고도를 모르면 순항 고도(10km) */
export function flightAltitude(altM: number | null): number {
  return 0.007 + Math.max(0, altM ?? 10_000) / 1000 / 6371;
}

/** 위에서 본 비행기 모양 (기수 +Y, 길이 1) */
function planeGeometry() {
  const half: [number, number][] = [
    [0, 0.5],
    [0.06, 0.32],
    [0.06, 0.1],
    [0.5, -0.06],
    [0.5, -0.14],
    [0.06, -0.06],
    [0.05, -0.32],
    [0.2, -0.42],
    [0.2, -0.48],
    [0, -0.44],
  ];
  const pts = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
  const s = new Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
  s.closePath();
  return new ShapeGeometry(s);
}

export function createFlightMesh(globeRadius: number): InstancedMesh {
  const mesh = new InstancedMesh(planeGeometry(), new MeshBasicMaterial({ color: FLIGHT_COLOR, side: DoubleSide }), MAX_FLIGHTS);
  mesh.count = 0;
  // 위치가 매초 바뀌므로 매번 경계를 다시 계산하지 않고 지구 전체를 덮는 경계를 고정한다 (화면 밖 판단·클릭 판정용)
  mesh.frustumCulled = false;
  mesh.boundingSphere = new Sphere(new Vector3(), globeRadius * 1.2);
  return mesh;
}

/**
 * 비행기 레이어 한 묶음: 모든 비행기(InstancedMesh) + 마우스를 올린 비행기 강조(흰 기체 + 하늘색 고리).
 * 지구본에는 묶음(group)을 넣고, 위치·강조는 아래 함수들로만 바꾼다.
 */
export interface FlightLayer {
  group: Group;
  mesh: InstancedMesh;
  /** 마우스를 올린 비행기 강조 */
  highlight: Group;
  /** 고른 비행기 강조 (카드를 닫을 때까지) — 마우스 강조와 따로라 다른 비행기에 마우스를 올려도 남는다 */
  selection: Group;
}

function highlightGroup(mesh: InstancedMesh, ringColor: string, ringScale: number): Group {
  const g = new Group();
  g.matrixAutoUpdate = false;
  g.visible = false;
  const plane = new Mesh(mesh.geometry, new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide }));
  plane.position.z = 0.02; // 원래 기체보다 살짝 위 — 같은 높이면 두 모양이 번갈아 깜빡인다
  g.add(plane);
  const ring = new Mesh(new RingGeometry(0.62, 0.78, 40), new MeshBasicMaterial({ color: ringColor, side: DoubleSide, transparent: true, opacity: 0.95 }));
  ring.position.z = -0.01; // 기체 바로 아래
  ring.scale.setScalar(ringScale);
  g.add(ring);
  return g;
}

export function createFlightLayer(globeRadius: number): FlightLayer {
  const mesh = createFlightMesh(globeRadius);
  const highlight = highlightGroup(mesh, HOVER_RING, 1);
  const selection = highlightGroup(mesh, SELECTED_RING, 1.15);
  const group = new Group();
  group.add(mesh, selection, highlight);
  return { group, mesh, highlight, selection };
}

/** 모든 비행기 색을 바꾼다 (같은 재질 하나를 쓰므로 한 번에) */
export function setFlightColor(layer: FlightLayer, color: string) {
  const m = layer.mesh.material as MeshBasicMaterial;
  if (`#${m.color.getHexString()}` !== color) m.color.set(color);
}

/** 비행기를 모두 숨긴다 (레이어를 끄거나 자료가 없을 때). 빈 위치 목록을 돌려준다 */
export function clearFlightLayer(layer: FlightLayer): FlightPoint[] {
  layer.mesh.count = 0;
  layer.highlight.visible = false;
  layer.selection.visible = false;
  return [];
}

export function disposeFlightLayer(layer: FlightLayer) {
  layer.group.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  layer.mesh.dispose();
}

/** 지금 그린 비행기 위치 (위도·경도 + 지구본 좌표 — 마우스 아래 비행기를 찾는 데 쓴다) */
export interface FlightPoint {
  flight: Flight;
  lat: number;
  lng: number;
  x: number;
  y: number;
  z: number;
  /** 강조 모형을 같은 자세로 놓기 위한 진행 방향(도) */
  trackDeg?: number;
}

const m = new Matrix4();
const size = new Vector3();
const basis = { up: new Vector3(), forward: new Vector3(), right: new Vector3() };

function placeMatrix(lat: number, lng: number, trackDeg: number, x: number, y: number, z: number, scale: number) {
  flightBasis(lat, lng, trackDeg, basis);
  m.makeBasis(basis.right, basis.forward, basis.up);
  size.setScalar(scale);
  m.scale(size);
  m.setPosition(x, y, z);
  return m;
}

/** 1초마다: 예측 위치·방향으로 각 기체를 옮긴다. 그린 위치 목록을 돌려준다 */
export function updateFlightMesh(mesh: InstancedMesh, flights: Flight[], nowSec: number, maxSec: number, scale: number, globeRadius: number): FlightPoint[] {
  const points: FlightPoint[] = [];
  const n = Math.min(flights.length, MAX_FLIGHTS);
  for (let i = 0; i < n; i++) {
    const f = flights[i];
    const p = projectFlight(f, nowSec, maxSec);
    const c = globeXYZ(p.lat, p.lng, flightAltitude(f.altM), globeRadius);
    const trackDeg = f.trackDeg ?? 0;
    mesh.setMatrixAt(i, placeMatrix(p.lat, p.lng, trackDeg, c.x, c.y, c.z, scale));
    points.push({ flight: f, lat: p.lat, lng: p.lng, x: c.x, y: c.y, z: c.z, trackDeg });
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  return points;
}

/** 마우스를 올린 비행기 강조 (null이면 숨김). 기체보다 크게 그려 눈에 띄게 한다 */
function placeHighlight(h: Group, point: FlightPoint | null, scale: number) {
  if (!point) {
    h.visible = false;
    return;
  }
  h.matrix.copy(placeMatrix(point.lat, point.lng, point.trackDeg ?? 0, point.x, point.y, point.z, scale * HIGHLIGHT_SCALE));
  h.matrixWorldNeedsUpdate = true;
  h.visible = true;
}

/** 마우스를 올린 비행기 강조 (null이면 끔) */
export const setFlightHighlight = (layer: FlightLayer, point: FlightPoint | null, scale: number) => placeHighlight(layer.highlight, point, scale);
/** 고른 비행기 강조 (null이면 끔) */
export const setFlightSelection = (layer: FlightLayer, point: FlightPoint | null, scale: number) => placeHighlight(layer.selection, point, scale);

const sp = new Vector3();
const cam = new Vector3();
const viewProj = new Matrix4();

/**
 * 마우스(화면 픽셀 mx, my) 아래 비행기: 화면에서 `maxPx` 안에 있는 가장 가까운 비행기.
 * 비행기는 땅보다 떠 있어서 땅 위치로 찾으면 비스듬히 볼 때 어긋나므로, 실제로 그려진 화면 위치로 찾는다.
 * 지구 뒤편(카메라에서 안 보이는 쪽) 비행기는 고르지 않는다.
 */
export function pickFlightOnScreen(points: FlightPoint[], camera: Camera, width: number, height: number, mx: number, my: number, maxPx: number): FlightPoint | null {
  camera.getWorldPosition(cam);
  // 화면 좌표 변환(보기 × 투영)을 한 번만 곱해 둔다 — 점마다 두 번 곱하던 Vector3.project와 같은 결과
  viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  let best: FlightPoint | null = null;
  let bestD2 = maxPx * maxPx;
  for (const p of points) {
    // 지구 바깥을 향한 면이 카메라 쪽인지 (점의 법선 · 카메라 방향 > 0)
    if (p.x * (cam.x - p.x) + p.y * (cam.y - p.y) + p.z * (cam.z - p.z) <= 0) continue;
    sp.set(p.x, p.y, p.z).applyMatrix4(viewProj);
    if (sp.z > 1) continue;
    const sx = ((sp.x + 1) / 2) * width;
    const sy = ((1 - sp.y) / 2) * height;
    const d2 = (sx - mx) ** 2 + (sy - my) ** 2;
    if (d2 <= bestD2) {
      best = p;
      bestD2 = d2;
    }
  }
  return best;
}
