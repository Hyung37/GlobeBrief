// 비행기 레이어 그리기: 수천 대를 하나의 InstancedMesh(같은 모양을 한 번에 그림)로 그리고,
// 1초마다 예측 위치·진행 방향으로 각 기체의 위치·회전만 바꾼다. 비행기마다 3D 물체를 따로 만들면 화면이 멈춘다.
import { DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Shape, ShapeGeometry, Sphere, Vector3 } from "three";
import { projectFlight, type Flight } from "@/lib/layers/flights";

/** 한 번에 그릴 수 있는 최대 비행기 수 (전 세계 떠 있는 비행기는 보통 5천~1만 대) */
export const MAX_FLIGHTS = 20_000;
const FLIGHT_COLOR = "#fbbf24";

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
export function flightBasis(lat: number, lng: number, trackDeg: number, out?: { up: Vector3; forward: Vector3; right: Vector3 }) {
  const b = out ?? { up: new Vector3(), forward: new Vector3(), right: new Vector3() };
  const p = globeXYZ(lat, lng, 0, 1);
  b.up.set(p.x, p.y, p.z).normalize();
  // 북쪽 = 북극 방향(+Y)을 그 자리 지면에 눕힌 것. 극 바로 위에서는 정해지지 않으므로 +Z를 대신 쓴다
  const north = new Vector3(0, 1, 0).addScaledVector(b.up, -b.up.y);
  if (north.lengthSq() < 1e-12) north.set(0, 0, 1).addScaledVector(b.up, -b.up.z);
  north.normalize();
  const east = new Vector3().crossVectors(north, b.up);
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

/** 비행기를 모두 숨긴다 (레이어를 끄거나 자료가 없을 때). 빈 위치 목록을 돌려준다 */
export function clearFlightMesh(mesh: InstancedMesh): FlightPoint[] {
  mesh.count = 0;
  return [];
}

export function disposeFlightMesh(mesh: InstancedMesh) {
  mesh.geometry.dispose();
  (mesh.material as MeshBasicMaterial).dispose();
  mesh.dispose();
}

/** 지금 보이는 비행기 위치 (누른 곳의 비행기를 찾는 데 쓴다) */
export interface FlightPoint {
  flight: Flight;
  lat: number;
  lng: number;
}

const m = new Matrix4();
const size = new Vector3();
const basis = { up: new Vector3(), forward: new Vector3(), right: new Vector3() };

/** 1초마다: 예측 위치·방향으로 각 기체를 옮긴다. 그린 위치 목록을 돌려준다 */
export function updateFlightMesh(mesh: InstancedMesh, flights: Flight[], nowSec: number, maxSec: number, scale: number, globeRadius: number): FlightPoint[] {
  const points: FlightPoint[] = [];
  const n = Math.min(flights.length, MAX_FLIGHTS);
  size.setScalar(scale);
  for (let i = 0; i < n; i++) {
    const f = flights[i];
    const p = projectFlight(f, nowSec, maxSec);
    const c = globeXYZ(p.lat, p.lng, flightAltitude(f.altM), globeRadius);
    flightBasis(p.lat, p.lng, f.trackDeg ?? 0, basis);
    m.makeBasis(basis.right, basis.forward, basis.up);
    m.scale(size);
    m.setPosition(c.x, c.y, c.z);
    mesh.setMatrixAt(i, m);
    points.push({ flight: f, lat: p.lat, lng: p.lng });
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  return points;
}
