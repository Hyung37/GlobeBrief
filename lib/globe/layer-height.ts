// 지구본 층 높이 (지표면 위, 지구 반지름 = 1). 2026-11-30: 국경이 지구 사진과 어긋나 보이던 문제.
// 자료(Natural Earth 1:50m 국경, NASA Blue Marble 사진)는 둘 다 정확하고, 어긋남은 그리는 높이에서 생겼다 — 나라 층이 땅보다
// 떠 있으면 가까이서 비스듬히 볼 때 화면 바깥쪽으로 밀려 보인다(시차).
// 1차: 가까이 갈수록 층을 낮춤 → 지구본 가장자리에서는 여전히 삐져나옴(인도 칸이 테두리 밖으로).
// 2차(지금): 나라 면을 땅에 붙이고(1km 미만), 땅과 앞뒤를 못 가리는 깜빡임은 깊이 보정으로 막는다(components/brief/globeGroundLayer.ts —
// 보정량이 카메라 거리에 맞춰 저절로 바뀐다). 점(진앙·분쟁 사건)은 작은 원판이라 예전처럼 띄우되 가까이 갈수록 낮춘다.
import { HOME_ALTITUDE } from "./zoom";

/** 나라 면을 나누는 간격(도). 조각 가운데가 둥근 표면 아래로 처지는 깊이(1°면 ≈0.00004)가 땅 높이보다 작아야 파고들지 않는다 */
export const CAP_RESOLUTION_DEG = 1;

/**
 * 나라 면 높이. 차이는 마우스 고르기 순서용(위에 있는 것에 먼저 닿는다) — 나라 < 고른 나라 < 피해 범위 원.
 * 그리는 순서(땅 앞에 늘 보이기)는 높이가 아니라 깊이 보정이 맡는다.
 */
export const GROUND_ALT = { country: 0.0001, selected: 0.00012, zone: 0.00014 } as const;

/**
 * 점(진앙·분쟁 사건)의 처음 화면 높이에서의 높이 — 늘 나라 면보다 위(마우스가 먼저 닿게; 예전엔 점이 나라 면 아래에 깔려
 * 나라 위의 점을 고를 수 없었다, 2026-11-28). 구름이 보일 때 구름 위로 올리는 높이는 BriefGlobe의 ALT_ABOVE_CLOUDS.
 */
export const POINT_ALT_HOME = 0.0032;
/** 점을 낮추는 한계 (나라 면들보다 위) */
const POINT_ALT_MIN = 0.0004;

const depthSpan = (cameraAlt: number) => (1 + cameraAlt) ** 2 - 1;

/** 점 높이 배율: 처음 화면 높이 이상이면 1, 가까이 갈수록 깊이 정밀도와 같은 비율(D²−1, D = 지구 중심~카메라/반지름)로 작게 */
export function pointScale(cameraAlt: number): number {
  return Math.min(1, Math.max(POINT_ALT_MIN / POINT_ALT_HOME, depthSpan(cameraAlt) / depthSpan(HOME_ALTITUDE)));
}

export const pointAltitude = (cameraAlt: number) => POINT_ALT_HOME * pointScale(cameraAlt);
