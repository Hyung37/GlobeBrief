// 지구본 위 납작한 표시(진앙·분쟁 사건) — 2026-11-28.
// 지구본 라이브러리의 "점"은 땅에서 솟은 원기둥이라, 나라 면 위로 올리면(고를 수 있게) 탑처럼 보였다.
// 그래서 땅과 평행하게 눕힌 얇은 원판을 물체 층(objects, 지표를 향하게 눕힘)에 띄운다. 높이를 올려도 납작하다.
import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type Object3D } from "three";

/** 지구본 반지름(three-globe 기준 100) → 1도 = 이만큼의 길이 */
const UNITS_PER_DEG = (Math.PI / 180) * 100;
/** 진앙 원판 안쪽(빨강) : 바깥 흰 테두리 */
const INNER = 0.78;

// 모양·재질은 함께 쓴다 (수백 개를 따로 만들지 않게)
const DISC = new CircleGeometry(1, 28);
const QUAKE_DISC = new CircleGeometry(INNER, 28);
const QUAKE_RING = new RingGeometry(INNER, 1, 28);
const materials = new Map<string, MeshBasicMaterial>();
const material = (color: string) => {
  let m = materials.get(color);
  if (!m) materials.set(color, (m = new MeshBasicMaterial({ color, side: DoubleSide })));
  return m;
};

/** 진앙: 빨간 원판 + 흰 테두리 (빨간 분쟁 나라 위에서도 보이게). 피해 예상 지진은 더 진한 빨강 */
export function buildQuakeMarker(damage: boolean): Object3D {
  const g = new Group();
  g.add(new Mesh(QUAKE_RING, material("#ffffff")));
  g.add(new Mesh(QUAKE_DISC, material(damage ? "#ef4444" : "#f87171")));
  return g;
}

/** 분쟁 사건: 종류별 색 원판 */
export function buildEventMarker(color: string): Object3D {
  return new Mesh(DISC, material(color));
}

/** 원판 바깥 반지름(도)을 정한다 — 가까이 갈수록 작게 하려고 확대할 때마다 다시 부른다 */
export function setMarkerRadius(obj: Object3D, radiusDeg: number) {
  obj.scale.setScalar(Math.max(radiusDeg, 0.01) * UNITS_PER_DEG);
}
