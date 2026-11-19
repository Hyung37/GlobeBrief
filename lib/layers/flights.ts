// 비행기 레이어(구독자 전용): OpenSky 상태 벡터 정리, 화면 전송용 짧은 형식, 1초마다 예측 이동, 누른 곳의 비행기 찾기.
// 서버는 OpenSky를 정해진 주기로만 부르고, 그 사이 위치는 브라우저가 속도·방향으로 예측한다(위성과 같은 방식).
import type { Lang } from "../contracts/ai";
import { localeOf } from "../i18n";
import { haversineKm } from "./earthquakes";

export interface Flight {
  /** ICAO 24비트 주소(기체 고유 번호, 16진수) */
  id: string;
  /** 편명. 없으면 null */
  callsign: string | null;
  /** 기체 등록 국가 (영문, OpenSky 그대로) */
  country: string;
  lat: number;
  lng: number;
  /** 고도(m): GPS 고도, 없으면 기압 고도 */
  altM: number | null;
  /** 지면 속도(m/s) */
  speedMs: number | null;
  /** 진행 방향(도, 북쪽 0° 시계 방향) */
  trackDeg: number | null;
  /** 위치를 잰 시각 (유닉스 초) */
  at: number;
}

/** 화면으로 보내는 짧은 형식 (비행기 수천 대라 키 이름을 빼서 크기를 줄인다) */
export type FlightTuple = [id: string, callsign: string | null, country: string, lat: number, lng: number, altM: number | null, speedMs: number | null, trackDeg: number | null, at: number];

/** 이보다 오래된 위치는 신호가 끊긴 것으로 보고 뺀다 (초) */
export const MAX_POSITION_AGE_SEC = 300;

/** OpenSky 하루 크레딧 (공식 문서: 익명 400, 계정 4,000). 전 세계 한 번 = 4크레딧 */
export const OPENSKY_DAILY_CREDITS = { anonymous: 400, account: 4000 } as const;
export const GLOBAL_CALL_CREDITS = 4;

/** 서버가 OpenSky를 다시 부르는 주기(초). 계정·익명 모두 15분 (2026-11-18 사용자 결정 — 계정은 하루 384크레딧만 씀) */
export const FLIGHT_REFRESH_SEC = { account: 900, anonymous: 900 } as const;

export function creditsPerDay(refreshSec: number, creditsPerCall = GLOBAL_CALL_CREDITS): number {
  return Math.ceil(86_400 / refreshSec) * creditsPerCall;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** OpenSky /states/all 응답 → 떠 있는 비행기 목록. 형식이 틀리면 오류 (빈 목록으로 감추지 않는다) */
export function parseOpenSkyStates(body: unknown): { time: number; flights: Flight[] } {
  const b = body as { time?: unknown; states?: unknown };
  if (!b || typeof b !== "object" || typeof b.time !== "number" || (b.states !== null && !Array.isArray(b.states)))
    throw new Error("OpenSky 비행기 자료 형식이 예상과 다릅니다.");
  const time = b.time;
  const flights: Flight[] = [];
  for (const s of (b.states as unknown[][] | null) ?? []) {
    if (!Array.isArray(s)) continue;
    const lng = num(s[5]);
    const lat = num(s[6]);
    const at = num(s[3]);
    if (lat == null || lng == null || at == null || s[8] === true || time - at > MAX_POSITION_AGE_SEC) continue;
    const callsign = typeof s[1] === "string" ? s[1].trim() || null : null;
    flights.push({
      id: String(s[0]),
      callsign,
      country: typeof s[2] === "string" ? s[2] : "",
      lat,
      lng,
      altM: num(s[13]) ?? num(s[7]),
      speedMs: num(s[9]),
      trackDeg: num(s[10]),
      at,
    });
  }
  return { time, flights };
}

const r4 = (v: number) => Math.round(v * 10_000) / 10_000;
const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);

export function toTuple(f: Flight): FlightTuple {
  return [f.id, f.callsign, f.country, r4(f.lat), r4(f.lng), f.altM == null ? null : Math.round(f.altM), r1(f.speedMs), r1(f.trackDeg), f.at];
}

export function fromTuple(t: FlightTuple): Flight {
  const [id, callsign, country, lat, lng, altM, speedMs, trackDeg, at] = t;
  return { id, callsign, country, lat, lng, altM, speedMs, trackDeg, at };
}

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** 출발점에서 방향(도) `bearingDeg`로 `distanceKm` 간 지점 (대원 항로) */
export function destination(lat: number, lng: number, bearingDeg: number, distanceKm: number): { lat: number; lng: number } {
  const d = distanceKm / R_KM;
  const φ1 = rad(lat);
  const θ = rad(bearingDeg);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
  const λ2 = rad(lng) + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: deg(φ2), lng: ((deg(λ2) + 540) % 360) - 180 };
}

/** `nowSec` 시각의 예측 위치: 잰 위치에서 속도 × 지난 시간만큼 진행 방향으로. 최대 `maxSec`초까지만 예측한다 */
export function projectFlight(f: Flight, nowSec: number, maxSec: number): { lat: number; lng: number } {
  const dt = Math.min(maxSec, nowSec - f.at);
  if (dt <= 0 || f.speedMs == null || f.trackDeg == null) return { lat: f.lat, lng: f.lng };
  return destination(f.lat, f.lng, f.trackDeg, (f.speedMs * dt) / 1000);
}

/** 한 줄 요약 (마우스를 올렸을 때 말풍선): "✈ KAL017 · 10,973m · 900km/h" */
export function flightSummary(f: Flight, lang: Lang = "ko"): string {
  const locale = localeOf(lang);
  const parts = [`✈ ${f.callsign ?? f.id}`];
  if (f.altM != null) parts.push(`${Math.round(f.altM).toLocaleString(locale)}m`);
  if (f.speedMs != null) parts.push(`${Math.round(f.speedMs * 3.6).toLocaleString(locale)}km/h`);
  return parts.join(" · ");
}

/** 누른 지점에서 `maxKm` 안의 가장 가까운 비행기 */
export function nearestFlight<T extends { lat: number; lng: number }>(points: T[], lat: number, lng: number, maxKm: number): T | null {
  let best: T | null = null;
  let bestKm = maxKm;
  for (const p of points) {
    const km = haversineKm(lat, lng, p.lat, p.lng);
    if (km <= bestKm) {
      best = p;
      bestKm = km;
    }
  }
  return best;
}
