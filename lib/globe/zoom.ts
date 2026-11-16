/**
 * Camera altitude (globe radii above the surface) for focusing a country, from the angular
 * radius (degrees) of its main landmass. Smaller countries zoom in further; large ones less.
 *
 * Linear in the main landmass radius (Korea ≈ 0.35, Japan ≈ 0.7, US ≈ 2.0, Russia = max).
 * Clamped so tiny states don't zoom past the 4K texture / 110m border resolution and huge ones
 * stay in a whole-globe view.
 */
export const MIN_ALTITUDE = 0.3;
export const MAX_ALTITUDE = 2.6;

/** 시작(전체 지구본) 화면의 기본 고도 — 넓거나 정사각형인 영역용 */
export const HOME_ALTITUDE = 2.2;
/** 대기광까지 포함한 지구의 겉보기 반지름 (지구 반지름 = 1) */
const GLOBE_WITH_ATMOSPHERE = 1.12;

/**
 * 시작 화면 고도: 지구 전체(대기광 포함)가 가로·세로 모두 화면 안에 들어오게.
 * `aspect` = 지구본 영역 너비 ÷ 높이. 카메라 세로 시야각 `fovDeg`(three.js 기본 50°).
 * 넓은 화면은 HOME_ALTITUDE 그대로, 세로로 긴 휴대폰 화면은 더 멀리서 본다.
 */
export function homeAltitude(aspect: number, fovDeg = 50): number {
  const halfVertical = (fovDeg / 2) * (Math.PI / 180);
  const halfNarrowest = Math.atan(Math.tan(halfVertical) * Math.min(1, aspect));
  const needed = GLOBE_WITH_ATMOSPHERE / Math.sin(halfNarrowest) - 1;
  return Math.ceil(Math.max(HOME_ALTITUDE, needed) * 1000) / 1000;
}

export function focusAltitude(radiusDeg: number, opts: { narrow?: boolean } = {}): number {
  const base = 0.18 + 0.075 * radiusDeg;
  // Narrow screens show less ground horizontally, so pull back a little.
  const scaled = opts.narrow ? base * 1.35 : base;
  return Math.min(MAX_ALTITUDE, Math.max(MIN_ALTITUDE, Math.round(scaled * 1000) / 1000));
}
