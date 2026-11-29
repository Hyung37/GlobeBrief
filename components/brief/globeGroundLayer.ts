// 나라 면·국경선을 땅에 붙여 그리기 (2026-11-30). 나라 층을 띄우면 비스듬히 볼 때 지구 사진과 어긋나므로(시차) 땅에 붙이고,
// 땅과 앞뒤를 못 가려 깜빡이는 것은 깊이 보정으로 막는다:
//  - 면: WebGL polygonOffset — 보정량이 그 자리의 깊이 정밀도 단위라 카메라가 가까우면 작게, 멀면 크게 저절로 바뀐다
//  - 선: polygonOffset이 선에는 안 먹으므로 꼭짓점 셰이더에서 깊이를 같은 방식(깊이 버퍼 단위)으로 조금 당긴다
// 지구본 라이브러리(three-globe)가 나라마다 만드는 재질을 고친다 — 새 나라 객체가 생기면 다시 부르면 된다(이미 고친 것은 건너뜀).
import type { LineBasicMaterial, MeshBasicMaterial, Object3D } from "three";

export type GroundTier = "country" | "selected" | "zone";

/** 면 깊이 보정 (깊이 버퍼 단위, 음수 = 앞으로). 겹치는 층끼리도 순서가 서도록 층마다 다르게 */
export const CAP_OFFSET_UNITS: Record<GroundTier, number> = { country: -4, selected: -8, zone: -12 };
/** 기울어진 면(지구 가장자리)에서 더 당기는 비율 */
const CAP_OFFSET_FACTOR = -1;
/** 선 깊이 보정: 정규화 깊이(−1~1)에서 당기는 양 ≈ 깊이 버퍼 24비트의 약 20단위 — 면(최대 12단위)보다 앞 */
export const LINE_DEPTH_BIAS = 2.4e-6;

type PolygonObj = Object3D & { __globeObjType?: string; __defaultCapMaterial?: MeshBasicMaterial; __data?: { data?: unknown } };

function biasLine(m: LineBasicMaterial) {
  if (m.userData.gbGround) return;
  m.userData.gbGround = true;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>\n  gl_Position.z -= ${LINE_DEPTH_BIAS.toExponential()} * gl_Position.w;`,
    );
  };
  m.customProgramCacheKey = () => "gb-ground-line";
  m.needsUpdate = true;
}

/** 장면의 나라 객체 재질을 땅에 붙여 그리도록 고친다. `tierOf`: 그 나라 자료가 어느 층인지 (고른 나라가 바뀌면 다시 부른다) */
export function groundPolygons(scene: Object3D, tierOf: (feature: unknown) => GroundTier): void {
  scene.traverse((o) => {
    const obj = o as PolygonObj;
    if (obj.__globeObjType !== "polygon") return;
    const cap = obj.__defaultCapMaterial;
    if (cap) {
      const units = CAP_OFFSET_UNITS[tierOf(obj.__data?.data)];
      if (!cap.polygonOffset || cap.polygonOffsetUnits !== units) {
        cap.polygonOffset = true;
        cap.polygonOffsetFactor = CAP_OFFSET_FACTOR;
        cap.polygonOffsetUnits = units;
      }
    }
    const stroke = obj.children[1] as (Object3D & { material?: LineBasicMaterial }) | undefined;
    if (stroke?.material) biasLine(stroke.material);
  });
}
