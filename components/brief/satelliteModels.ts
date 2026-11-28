// 위성 3D 모형: 실제 위성 모양을 본뜬 단순 모형(모듈·태양전지판·안테나). 지구본(반지름 100) 위에서
// 보이도록 실제보다 훨씬 크게 그린다. 외부 3D 파일 없이 three.js 기본 도형으로만 만든다.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhongMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Object3D,
} from "three";
import type { SatelliteModel } from "@/lib/layers/satellites";

const mat = {
  white: () => new MeshPhongMaterial({ color: "#e5e7eb", specular: "#ffffff", shininess: 40 }),
  silver: () => new MeshPhongMaterial({ color: "#cbd5e1", specular: "#ffffff", shininess: 80 }),
  gold: () => new MeshPhongMaterial({ color: "#d4a017", emissive: "#3b2a00", specular: "#fff1b8", shininess: 60 }),
  solar: () => new MeshPhongMaterial({ color: "#1e3a8a", emissive: "#0b1a4a", specular: "#93c5fd", shininess: 90 }),
  solarGold: () => new MeshPhongMaterial({ color: "#b7791f", emissive: "#2a1600", specular: "#fde68a", shininess: 70 }),
  dark: () => new MeshPhongMaterial({ color: "#1f2937" }),
};

function box(w: number, h: number, d: number, m: MeshPhongMaterial, x = 0, y = 0, z = 0) {
  const o = new Mesh(new BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  return o;
}

/** 길이 방향이 x축인 원통 */
function tubeX(r: number, len: number, m: MeshPhongMaterial, x = 0, y = 0, z = 0) {
  const o = new Mesh(new CylinderGeometry(r, r, len, 16), m);
  o.rotation.z = Math.PI / 2;
  o.position.set(x, y, z);
  return o;
}

/** 길이 방향이 z축인 원통 */
function tubeZ(r: number, len: number, m: MeshPhongMaterial, x = 0, y = 0, z = 0) {
  const o = new Mesh(new CylinderGeometry(r, r, len, 16), m);
  o.rotation.x = Math.PI / 2;
  o.position.set(x, y, z);
  return o;
}

/** 국제우주정거장: 긴 트러스 양 끝에 태양전지판 4쌍, 가운데 모듈 줄 */
function iss() {
  const g = new Group();
  g.add(box(6.4, 0.22, 0.22, mat.silver()));
  for (const x of [-2.9, -2.2, 2.2, 2.9]) for (const z of [-1.35, 1.35]) g.add(box(0.5, 0.03, 2.2, mat.solarGold(), x, 0, z));
  g.add(tubeZ(0.28, 2.6, mat.white(), 0, -0.35, 0));
  g.add(tubeX(0.24, 1.2, mat.white(), 0, -0.35, 0.9));
  for (const x of [-1.1, 1.1]) g.add(box(0.7, 0.03, 0.9, mat.white(), x, 0.25, 0)); // 방열판
  return g;
}

/** 톈궁: 핵심 모듈 + 좌우 실험 모듈(T자) + 큰 태양전지판 */
function tiangong() {
  const g = new Group();
  g.add(tubeZ(0.3, 2.2, mat.white()));
  g.add(tubeX(0.27, 3.2, mat.white(), 0, 0, -1.05));
  for (const x of [-2.4, 2.4]) g.add(box(1.5, 0.03, 0.7, mat.solar(), x, 0, -1.05));
  for (const z of [0.35, 0.75]) for (const x of [-0.9, 0.9]) g.add(box(1.1, 0.03, 0.3, mat.solar(), x, 0, z));
  return g;
}

/** 허블: 은색 원통 망원경 + 양옆 태양전지판 2장 + 앞쪽 덮개 */
function hubble() {
  const g = new Group();
  g.add(tubeZ(0.45, 2.4, mat.silver()));
  const lid = new Mesh(new CylinderGeometry(0.46, 0.46, 0.05, 16), mat.dark());
  lid.rotation.x = Math.PI / 2;
  lid.position.z = 1.22;
  g.add(lid);
  for (const x of [-0.95, 0.95]) g.add(box(0.53, 0.03, 2.0, mat.solar(), x, 0, -0.1));
  return g;
}

/** 지구 관측 위성(아리랑): 금박 몸체 + 양쪽 태양전지판 + 아래쪽 카메라 */
function earthObservation() {
  const g = new Group();
  g.add(box(0.8, 0.8, 1.0, mat.gold()));
  for (const x of [-1.25, 1.25]) g.add(box(1.5, 0.03, 0.7, mat.solar(), x, 0, 0));
  const cam = new Mesh(new CylinderGeometry(0.2, 0.25, 0.4, 16), mat.dark());
  cam.position.y = -0.6;
  g.add(cam);
  return g;
}

/** 정지궤도 위성(천리안): 금박 몸체 + 한쪽으로 긴 태양전지판 + 안테나 접시 */
function geostationary() {
  const g = new Group();
  g.add(box(1.0, 1.0, 1.2, mat.gold()));
  g.add(box(0.12, 0.12, 0.6, mat.silver(), 0.6, 0, 0));
  g.add(box(2.6, 0.03, 0.9, mat.solar(), 2.2, 0, 0));
  const dish = new Mesh(new SphereGeometry(0.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 4), mat.white());
  dish.rotation.x = Math.PI;
  dish.position.set(0, -0.55, 0);
  g.add(dish);
  return g;
}

function generic() {
  const g = new Group();
  g.add(box(0.7, 0.7, 0.7, mat.gold()));
  for (const x of [-1.1, 1.1]) g.add(box(1.3, 0.03, 0.6, mat.solar(), x, 0, 0));
  return g;
}

const BUILD: Record<SatelliteModel, () => Group> = {
  iss,
  tiangong,
  hubble,
  geostationary,
  "earth-observation": earthObservation,
  generic,
};

/** 모형 크기 배율: 국제우주정거장을 가장 크게 */
const SCALE: Record<SatelliteModel, number> = { iss: 1.2, tiangong: 1.1, hubble: 1.05, geostationary: 1.1, "earth-observation": 1.05, generic: 1.0 };

const glowTextures = new Map<string, CanvasTexture>();
function glowTexture(color: string): CanvasTexture {
  let t = glowTextures.get(color);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, `${color}cc`);
    grd.addColorStop(0.4, `${color}44`);
    grd.addColorStop(1, `${color}00`);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 64, 64);
    t = new CanvasTexture(c);
    glowTextures.set(color, t);
  }
  return t;
}

/** 마우스를 올리거나 고른 위성 둘레 고리 (늘 화면을 향하는 그림 — 어느 각도에서도 동그랗게 보인다) */
let ringTex: CanvasTexture | null = null;
function ringTexture(): CanvasTexture {
  if (!ringTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.strokeStyle = "rgba(255,255,255,0.35)"; // 바깥 은은한 빛
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(64, 64, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff"; // 선명한 고리
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(64, 64, 50, 0, Math.PI * 2);
    ctx.stroke();
    ringTex = new CanvasTexture(c);
  }
  return ringTex;
}
const PICK_RING = "pick-ring";

/** 위성 강조: 마우스가 닿음(옅은 고리) · 고름(굵고 진한 고리, 카드를 닫을 때까지) */
export type SatelliteHighlight = "none" | "hover" | "selected";
export function setSatelliteHighlight(obj: Object3D, state: SatelliteHighlight) {
  const ring = obj.getObjectByName(PICK_RING) as Sprite | undefined;
  if (!ring) return;
  ring.visible = state !== "none";
  if (state === "none") return;
  const m = ring.material as SpriteMaterial;
  const base = ring.userData.base as number;
  m.color.set(state === "selected" ? "#38bdf8" : "#e0f2fe");
  m.opacity = state === "selected" ? 1 : 0.8;
  ring.scale.setScalar(state === "selected" ? base * 1.15 : base);
}

/** 위성 모형 하나 + 멀리서도 찾기 쉽게 은은한 빛(한국 위성은 주황, 나머지는 하늘색) + 강조 고리(평소 숨김) */
export function buildSatelliteModel(model: SatelliteModel, korean: boolean): Object3D {
  const root = new Group();
  const body = BUILD[model]();
  body.scale.setScalar(SCALE[model]);
  body.rotation.set(0.5, 0.3, 0.2); // 비스듬히 놓아 판·몸체가 입체로 보이게
  root.add(body);
  const glow = new Sprite(
    new SpriteMaterial({ map: glowTexture(korean ? "#f59e0b" : "#38bdf8"), blending: AdditiveBlending, depthWrite: false, transparent: true }),
  );
  glow.scale.setScalar(model === "iss" ? 10 : 8);
  root.add(glow);
  const ring = new Sprite(new SpriteMaterial({ map: ringTexture(), transparent: true, depthWrite: false }));
  ring.name = PICK_RING;
  ring.userData.base = model === "iss" ? 13 : 11;
  ring.scale.setScalar(ring.userData.base);
  ring.visible = false;
  root.add(ring);
  return root;
}
