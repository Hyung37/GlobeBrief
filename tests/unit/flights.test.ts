import { describe, expect, it } from "vitest";
import {
  FLIGHT_REFRESH_SEC,
  MAX_POSITION_AGE_SEC,
  OPENSKY_DAILY_CREDITS,
  creditsPerDay,
  flightSummary,
  destination,
  fromTuple,
  nearestFlight,
  parseOpenSkyStates,
  projectFlight,
  toTuple,
  type Flight,
} from "@/lib/layers/flights";
import { haversineKm } from "@/lib/layers/earthquakes";

const NOW = 1_794_972_779;
// OpenSky /states/all 상태 벡터 (순서: icao24, callsign, origin_country, time_position, last_contact,
// longitude, latitude, baro_altitude, on_ground, velocity, true_track, vertical_rate, sensors, geo_altitude, squawk, spi, position_source)
const sv = (over: Partial<Record<number, unknown>> = {}) => {
  const base: unknown[] = ["88044a", "AIQ3035 ", "Thailand", NOW - 1, NOW - 1, 99.8391, 10.71, 11277.6, false, 226.33, 17.32, 0, null, 11400, "4557", false, 0];
  for (const [k, v] of Object.entries(over)) base[Number(k)] = v;
  return base;
};

describe("parseOpenSkyStates (OpenSky 응답 정리)", () => {
  it("떠 있는 비행기만, 편명 공백 제거, 고도는 GPS 고도 우선", () => {
    const { time, flights } = parseOpenSkyStates({ time: NOW, states: [sv()] });
    expect(time).toBe(NOW);
    expect(flights).toEqual([
      { id: "88044a", callsign: "AIQ3035", country: "Thailand", lat: 10.71, lng: 99.8391, altM: 11400, speedMs: 226.33, trackDeg: 17.32, at: NOW - 1 },
    ]);
  });

  it("땅 위·위치 없음·너무 오래된 위치는 뺀다", () => {
    const { flights } = parseOpenSkyStates({
      time: NOW,
      states: [
        sv({ 8: true }), // 지상
        sv({ 5: null }), // 경도 없음
        sv({ 6: null }), // 위도 없음
        sv({ 3: NOW - MAX_POSITION_AGE_SEC - 1 }), // 오래된 위치
        sv({ 3: null }), // 위치 시각 없음
        sv({ 0: "ok0001" }),
      ],
    });
    expect(flights.map((f) => f.id)).toEqual(["ok0001"]);
  });

  it("GPS 고도가 없으면 기압 고도, 둘 다 없으면 null. 빈 편명은 null", () => {
    const [a, b] = parseOpenSkyStates({ time: NOW, states: [sv({ 13: null }), sv({ 13: null, 7: null, 1: "        " })] }).flights;
    expect(a.altM).toBe(11277.6);
    expect(b.altM).toBeNull();
    expect(b.callsign).toBeNull();
  });

  it("비행기가 없으면(states: null) 빈 목록", () => {
    expect(parseOpenSkyStates({ time: NOW, states: null }).flights).toEqual([]);
  });

  it("형식이 틀리면 오류 — 빈 목록으로 감추지 않는다", () => {
    expect(() => parseOpenSkyStates({ states: [] })).toThrow();
    expect(() => parseOpenSkyStates("<html>")).toThrow();
    expect(() => parseOpenSkyStates({ time: NOW, states: "x" })).toThrow();
  });
});

describe("toTuple / fromTuple (화면으로 보내는 짧은 형식)", () => {
  it("되돌리면 같은 값 (좌표는 소수 4자리 ≈ 11m)", () => {
    const f: Flight = { id: "71c123", callsign: "KAL017", country: "Republic of Korea", lat: 37.123456, lng: 126.987654, altM: 10972.8, speedMs: 250.1, trackDeg: 45.5, at: NOW };
    const back = fromTuple(toTuple(f));
    expect(back).toEqual({ ...f, lat: 37.1235, lng: 126.9877, altM: 10973 });
  });
});

describe("destination / projectFlight (다음 자료까지 1초마다 예측 이동)", () => {
  it("동쪽으로 적도 위 111.2km ≈ 경도 1°", () => {
    const p = destination(0, 0, 90, 111.195);
    expect(p.lat).toBeCloseTo(0, 6);
    expect(p.lng).toBeCloseTo(1, 3);
  });

  it("속도 × 지난 시간만큼 진행 방향으로 이동한다", () => {
    const f: Flight = { id: "a", callsign: null, country: "", lat: 37, lng: 127, altM: 10000, speedMs: 250, trackDeg: 0, at: NOW };
    const p = projectFlight(f, NOW + 60, 600);
    expect(haversineKm(37, 127, p.lat, p.lng)).toBeCloseTo(15, 1); // 250m/s × 60s = 15km
    expect(p.lat).toBeGreaterThan(37); // 북쪽(0°)
  });

  it("예측은 maxSec까지만 (그 뒤로는 멈춤), 과거 시각이면 제자리", () => {
    const f: Flight = { id: "a", callsign: null, country: "", lat: 0, lng: 0, altM: null, speedMs: 200, trackDeg: 90, at: NOW };
    const far = projectFlight(f, NOW + 10_000, 120);
    expect(haversineKm(0, 0, far.lat, far.lng)).toBeCloseTo(24, 1); // 200 × 120s
    expect(projectFlight(f, NOW - 30, 120)).toEqual({ lat: 0, lng: 0 });
  });

  it("속도나 방향을 모르면 움직이지 않는다", () => {
    const f: Flight = { id: "a", callsign: null, country: "", lat: 10, lng: 20, altM: null, speedMs: null, trackDeg: 90, at: NOW };
    expect(projectFlight(f, NOW + 60, 600)).toEqual({ lat: 10, lng: 20 });
  });
});

describe("nearestFlight (누른 곳에서 가장 가까운 비행기)", () => {
  const pts = [
    { id: "a", lat: 37.5, lng: 127 },
    { id: "b", lat: 35.1, lng: 129 },
  ];
  it("허용 거리 안에서 가장 가까운 것", () => {
    expect(nearestFlight(pts, 35.2, 129.1, 50)?.id).toBe("b");
  });
  it("허용 거리 밖이면 null", () => {
    expect(nearestFlight(pts, 0, 0, 50)).toBeNull();
  });
});

describe("호출 주기와 OpenSky 하루 크레딧 (전 세계 1회 = 4크레딧)", () => {
  it("계정·익명 모두 15분마다 — 하루 종일 켜 둬도 한도 안", () => {
    expect(FLIGHT_REFRESH_SEC.account).toBe(900);
    expect(FLIGHT_REFRESH_SEC.anonymous).toBe(900);
    expect(creditsPerDay(FLIGHT_REFRESH_SEC.account)).toBeLessThanOrEqual(OPENSKY_DAILY_CREDITS.account);
    expect(creditsPerDay(FLIGHT_REFRESH_SEC.anonymous)).toBeLessThanOrEqual(OPENSKY_DAILY_CREDITS.anonymous);
  });
});

describe("flightSummary (마우스를 올렸을 때 말풍선)", () => {
  const f: Flight = { id: "71c123", callsign: "KAL017", country: "Republic of Korea", lat: 0, lng: 0, altM: 10972.8, speedMs: 250, trackDeg: 0, at: NOW };
  it("편명 · 고도 · 속도(km/h)", () => {
    expect(flightSummary(f)).toBe("✈ KAL017 · 10,973m · 900km/h");
  });
  it("편명이 없으면 기체 번호, 모르는 값은 뺀다", () => {
    expect(flightSummary({ ...f, callsign: null, altM: null, speedMs: null })).toBe("✈ 71c123");
  });
  it("영어 화면도 같은 형식", () => {
    expect(flightSummary(f, "en")).toBe("✈ KAL017 · 10,973m · 900km/h");
  });
});
