import { describe, expect, it } from "vitest";
import { CAP_RESOLUTION_DEG, GROUND_ALT, POINT_ALT_HOME, pointAltitude, pointScale } from "@/lib/globe/layer-height";
import { HOME_ALTITUDE, MAX_ALTITUDE, MIN_ALTITUDE } from "@/lib/globe/zoom";

// 국경이 지구 사진과 어긋나 보이던 문제 (2026-11-30). 나라 층이 땅보다 떠 있어 가까이서 비스듬히 보면 화면 바깥쪽으로
// 밀려 보였다(시차) — 1차로 가까이 갈수록 낮췄지만 지구본 가장자리에서 인도 칸이 테두리 밖으로 삐져나오는 등 남았다.
// 2차: 나라 면은 땅에 붙이고(1km 미만 — 화면 1픽셀보다 작은 시차) 깊이 보정으로 늘 땅 앞에 그린다(globeGroundLayer.ts).

const sag = (deg: number) => 1 - Math.cos(((deg / 2) * Math.PI) / 180); // 조각 가운데가 둥근 표면 아래로 처지는 깊이

describe("나라 면: 땅에 붙인다", () => {
  it("1km 미만 높이 (지구 반지름 6,371km 기준) — 어느 각도에서 봐도 어긋남이 화면 1픽셀보다 작다", () => {
    for (const a of Object.values(GROUND_ALT)) expect(a * 6371).toBeLessThan(1);
  });

  it("면 조각의 처짐보다 높다 — 면이 둥근 지구 아래로 파고들지 않는다", () => {
    expect(GROUND_ALT.country).toBeGreaterThan(sag(CAP_RESOLUTION_DEG));
    expect(sag(2)).toBeGreaterThan(GROUND_ALT.country); // 예전 2° 조각이면 처짐이 더 커서 파고들었다
  });

  it("마우스가 닿는 순서: 나라 < 고른 나라 < 피해 범위 원 < 점", () => {
    expect(GROUND_ALT.country).toBeLessThan(GROUND_ALT.selected);
    expect(GROUND_ALT.selected).toBeLessThan(GROUND_ALT.zone);
    for (let a = MIN_ALTITUDE; a <= MAX_ALTITUDE + 1e-9; a += 0.1) expect(pointAltitude(a)).toBeGreaterThan(GROUND_ALT.zone);
  });
});

describe("점(진앙·분쟁 사건): 가까이 갈수록 땅에 붙인다", () => {
  it("처음 화면 높이(멀리)에서는 예전 값 그대로", () => {
    expect(pointScale(HOME_ALTITUDE)).toBe(1);
    expect(pointAltitude(HOME_ALTITUDE)).toBe(POINT_ALT_HOME);
    expect(pointScale(MAX_ALTITUDE)).toBe(1);
  });

  it("깊이 정밀도와 같은 비율(D²−1)로 낮아지고, 가까이 갈수록 계속 낮아지거나 같다", () => {
    const d2 = (alt: number) => (1 + alt) ** 2 - 1;
    expect(pointScale(1.5)).toBeCloseTo(d2(1.5) / d2(HOME_ALTITUDE), 5);
    let prev = Infinity;
    for (let a = MAX_ALTITUDE; a >= MIN_ALTITUDE - 1e-9; a -= 0.1) {
      expect(pointScale(a)).toBeLessThanOrEqual(prev);
      prev = pointScale(a);
    }
  });
});
