import { describe, expect, it } from "vitest";
import { displayAltitude, isKoreanSatellite, parseTle, satPosition, satelliteLabel, satelliteModel } from "@/lib/layers/satellites";
import { circleRing, damageRadiusKm, epicenterSize, haversineKm, normalizeUsgs, quakeHalo, rippleRadiusDeg, shakemapContourUrl } from "@/lib/layers/earthquakes";

// CelesTrak에서 받은 실제 ISS 궤도 자료 (기준 시각 2026-11-15 21:58 UTC)
const ISS_TLE = `ISS (ZARYA)
1 25544U 98067A   26319.91560506  .00009214  00000+0  17269-3 0  9996
2 25544  51.6321 269.2481 0007362  30.2971 329.8442 15.49402183595279
`;

describe("위성: TLE 읽기", () => {
  it("이름 줄 + 두 줄을 한 위성으로 읽고 NORAD 번호를 뽑는다", () => {
    const [iss] = parseTle(ISS_TLE);
    expect(iss.name).toBe("ISS (ZARYA)");
    expect(iss.norad).toBe(25544);
    expect(iss.line1.startsWith("1 25544U")).toBe(true);
    expect(iss.line2.startsWith("2 25544")).toBe(true);
  });

  it("빈 줄·잘린 자료는 건너뛰고, 잔해(DEB)·로켓 몸체(R/B)는 뺀다", () => {
    const [, l1, l2] = ISS_TLE.split("\n");
    const text = `${ISS_TLE}\nKOMPSAT-1 DEB\n${l1}\n${l2}\nSL-4 R/B\n${l1}\n${l2}\nBROKEN\n1 only-one-line\n`;
    expect(parseTle(text).map((s) => s.name)).toEqual(["ISS (ZARYA)"]);
    expect(parseTle(`KOMPSAT-1 DEB\n${l1}\n${l2}`)).toEqual([]); // 형식은 맞아도 잔해는 뺀다
  });
});

describe("위성: 위치 계산", () => {
  it("ISS는 기준 시각 근처에서 고도 380~450km, 위도 ±51.7° 안, 속도 약 7.7km/s", () => {
    const [iss] = parseTle(ISS_TLE);
    const p = satPosition(iss, new Date(Date.UTC(2026, 10, 15, 22, 0, 0)))!;
    expect(p.altKm).toBeGreaterThan(380);
    expect(p.altKm).toBeLessThan(450);
    expect(Math.abs(p.lat)).toBeLessThanOrEqual(51.7);
    expect(p.lng).toBeGreaterThanOrEqual(-180);
    expect(p.lng).toBeLessThanOrEqual(180);
    expect(p.speedKmS).toBeGreaterThan(7.5);
    expect(p.speedKmS).toBeLessThan(7.8);
  });

  it("1분 뒤에는 다른 곳에 있다 (실시간으로 움직임)", () => {
    const [iss] = parseTle(ISS_TLE);
    const t = Date.UTC(2026, 10, 15, 22, 0, 0);
    const a = satPosition(iss, new Date(t))!;
    const b = satPosition(iss, new Date(t + 60_000))!;
    expect(Math.hypot(a.lat - b.lat, a.lng - b.lng)).toBeGreaterThan(1);
  });

  it("지구본 표시 높이: 낮은 궤도는 실제 비율, 정지궤도처럼 먼 위성은 화면 안으로 줄인다", () => {
    expect(displayAltitude(420)).toBeCloseTo(420 / 6371, 5);
    expect(displayAltitude(35_786)).toBeLessThanOrEqual(0.6);
    expect(displayAltitude(35_786)).toBeGreaterThan(displayAltitude(2_000));
  });
});

describe("위성: 한국어 이름", () => {
  it.each([
    ["ISS (ZARYA)", "국제우주정거장"],
    ["CSS (TIANHE)", "톈궁 우주정거장"],
    ["HST", "허블 우주망원경"],
    ["GEO-KOMPSAT-2A", "천리안 2A호"],
    ["ARIRANG-3 (KOMPSAT-3)", "아리랑 3호"],
    ["KOMPSAT-3A", "아리랑 3A호"],
    ["KOMPSAT-7", "아리랑 7호"],
  ])("%s → %s", (name, label) => {
    expect(satelliteLabel(name)).toBe(label);
  });

  it("모르는 위성은 원래 이름 그대로", () => {
    expect(satelliteLabel("NOAA 20")).toBe("NOAA 20");
  });

  it("영어 화면은 영어 이름", () => {
    expect(satelliteLabel("ISS (ZARYA)", "en")).toBe("International Space Station");
    expect(satelliteLabel("GEO-KOMPSAT-2A", "en")).toBe("Chollian 2A");
    expect(satelliteLabel("KOMPSAT-3A", "en")).toBe("Arirang 3A");
    expect(satelliteLabel("NOAA 20", "en")).toBe("NOAA 20");
  });
});

describe("위성: 3D 모형 종류", () => {
  it.each([
    ["ISS (ZARYA)", "iss"],
    ["CSS (TIANHE)", "tiangong"],
    ["HST", "hubble"],
    ["GEO-KOMPSAT-2A", "geostationary"],
    ["ARIRANG-3 (KOMPSAT-3)", "earth-observation"],
    ["KOMPSAT-7", "earth-observation"],
    ["NOAA 20", "generic"],
  ] as const)("%s → %s", (name, kind) => {
    expect(satelliteModel(name)).toBe(kind);
  });

  it("한국 위성(아리랑·천리안)인지", () => {
    expect(isKoreanSatellite("GEO-KOMPSAT-2B")).toBe(true);
    expect(isKoreanSatellite("ARIRANG-5 (KOMPSAT-5)")).toBe(true);
    expect(isKoreanSatellite("ISS (ZARYA)")).toBe(false);
  });
});

describe("지진: 진앙에서 퍼지는 물결 (분쟁 점과 구분 — 2026-11-28)", () => {
  it("규모가 클수록 넓게 퍼진다 (각도, M4.5 ≈ 1° … 상한 있음)", () => {
    expect(rippleRadiusDeg(4.5)).toBeCloseTo(1, 5);
    expect(rippleRadiusDeg(6)).toBeGreaterThan(rippleRadiusDeg(5));
    expect(rippleRadiusDeg(7)).toBeGreaterThan(rippleRadiusDeg(6));
    expect(rippleRadiusDeg(9.5)).toBe(rippleRadiusDeg(8.5)); // 상한
    expect(rippleRadiusDeg(3)).toBe(rippleRadiusDeg(4.5)); // 하한
  });
});

describe("지진: 진앙 흰 테두리 점", () => {
  // 2026-11-28 버그: 테두리 점에 위도·경도가 없어 위치가 NaN → 지구본의 마우스 판별 거리 정렬이 깨져
  // 지진 레이어를 켜면 나라를 경계선에서만 고를 수 있었다. 지구본에 넘기는 점은 모두 위도·경도가 숫자여야 한다
  it("진앙과 같은 위도·경도를 가진다", () => {
    const q = { id: "q", mag: 6.1, place: "x", time: "2026-11-27T00:00:00Z", lat: 36.5, lng: 141.2, depthKm: 10, url: "", detail: null, mmi: null, damage: null };
    const h = quakeHalo(q);
    expect(h).toMatchObject({ halo: true, lat: 36.5, lng: 141.2 });
    expect(Number.isFinite(h.lat) && Number.isFinite(h.lng)).toBe(true);
    expect(h.quake).toBe(q);
  });
});

describe("지진: USGS 자료 정리", () => {
  const feed = {
    metadata: { generated: 1794829906000 },
    features: [
      { id: "a", properties: { mag: 2.6, place: "Alaska", time: 1794824475655, url: "https://e/a", detail: "https://d/a", mmi: 3.1, type: "earthquake" }, geometry: { type: "Point", coordinates: [-151.4, 59.9, 71] } },
      { id: "b", properties: { mag: 5.1, place: "Japan", time: 1794820000000, url: "https://e/b", detail: "https://d/b", mmi: 6.4, type: "earthquake" }, geometry: { type: "Point", coordinates: [142.1, 38.2, 30.5] } },
      { id: "c", properties: { mag: 3.0, place: "Quarry", time: 1794820000000, url: "https://e/c", type: "quarry blast" }, geometry: { type: "Point", coordinates: [0, 0, 0] } },
      { id: "d", properties: { mag: null, place: "?", time: 1794820000000, url: "https://e/d", type: "earthquake" }, geometry: { type: "Point", coordinates: [0, 0, 0] } },
      { id: "e", properties: { mag: 4.6, place: "Sea", time: 1794820000000, url: "https://e/e", type: "earthquake" }, geometry: { type: "Point", coordinates: [10, 20, 5] } },
    ],
  };

  it("지진만, 규모 있는 것만 남기고 큰 규모부터 (최대 진도·상세 주소 포함, 없으면 null)", () => {
    const { items, generatedAt } = normalizeUsgs(feed);
    expect(items.map((q) => q.id)).toEqual(["b", "e", "a"]);
    expect(items[0]).toEqual({
      id: "b", mag: 5.1, place: "Japan", time: new Date(1794820000000).toISOString(), lat: 38.2, lng: 142.1, depthKm: 30.5, url: "https://e/b", detail: "https://d/b", mmi: 6.4,
    });
    expect(items[1]).toMatchObject({ id: "e", mmi: null, detail: null });
    expect(generatedAt).toBe(new Date(1794829906000).toISOString());
  });

  it("형식이 틀린 자료는 오류로 알린다 (빈 목록으로 감추지 않음)", () => {
    expect(() => normalizeUsgs({ nope: true })).toThrow();
  });

  it("진앙 점 크기는 규모가 클수록 크다", () => {
    expect(epicenterSize(5)).toBeGreaterThan(epicenterSize(4.5));
    expect(epicenterSize(7)).toBeGreaterThan(epicenterSize(5));
    expect(epicenterSize(4.5)).toBeGreaterThan(0);
  });
});

describe("지진: 피해 범위 원 (USGS ShakeMap 진도 VI 이상)", () => {
  it("두 지점 거리 (서울–부산 약 325km)", () => {
    expect(haversineKm(37.5665, 126.978, 35.1796, 129.0756)).toBeGreaterThan(315);
    expect(haversineKm(37.5665, 126.978, 35.1796, 129.0756)).toBeLessThan(335);
  });

  // 진앙 (0, 0). 진도 6.0 선은 동쪽 1°(약 111km), 6.5 선은 0.5°, 5.0 선은 3° 떨어져 있다
  const contours = {
    type: "FeatureCollection",
    features: [
      { properties: { value: 5.0, units: "mmi" }, geometry: { type: "MultiLineString", coordinates: [[[3, 0], [0, 3], [-3, 0]]] } },
      { properties: { value: 6.0, units: "mmi" }, geometry: { type: "MultiLineString", coordinates: [[[1, 0], [0, 0.8], [-0.9, 0]]] } },
      { properties: { value: 6.5, units: "mmi" }, geometry: { type: "LineString", coordinates: [[0.5, 0], [0, 0.5]] } },
    ],
  };

  it("진도 VI 이상 선 중 진앙에서 가장 먼 곳까지가 반지름 (진도 V 선은 무시)", () => {
    const r = damageRadiusKm(0, 0, contours)!;
    expect(r).toBeGreaterThan(105);
    expect(r).toBeLessThan(117);
  });

  it("진도 VI 이상 선이 없으면 피해 범위 없음(null)", () => {
    expect(damageRadiusKm(0, 0, { type: "FeatureCollection", features: [contours.features[0]] })).toBeNull();
    expect(() => damageRadiusKm(0, 0, { nope: 1 })).toThrow();
  });

  it("ShakeMap 상세 자료에서 진도 등고선 파일 주소를 찾는다", () => {
    const detail = { properties: { products: { shakemap: [{ contents: { "download/cont_mmi.json": { url: "https://x/cont_mmi.json" } } }] } } };
    expect(shakemapContourUrl(detail)).toBe("https://x/cont_mmi.json");
    expect(shakemapContourUrl({ properties: { products: {} } })).toBeNull();
  });

  it("원 모양: 모든 꼭짓점이 진앙에서 같은 거리, 처음과 끝이 같다(닫힌 다각형)", () => {
    const ring = circleRing(37.5, 127, 120, 48);
    expect(ring).toHaveLength(49);
    expect(ring[0]).toEqual(ring[48]);
    for (const [lng, lat] of ring) expect(haversineKm(37.5, 127, lat, lng)).toBeCloseTo(120, 0);
  });

  it("날짜변경선 근처(통가)에서도 원이 둘로 갈라지지 않는다 (경도가 이어짐)", () => {
    const ring = circleRing(-20, 179.5, 200, 36);
    for (let i = 1; i < ring.length; i++) expect(Math.abs(ring[i][0] - ring[i - 1][0])).toBeLessThan(10);
  });
});
