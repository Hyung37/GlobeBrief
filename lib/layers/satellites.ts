// 위성 레이어: CelesTrak 궤도 자료(TLE) 읽기, 한국어 이름, 실시간 위치 계산(satellite.js, 브라우저·서버 공용).
import { degreesLat, degreesLong, eciToGeodetic, gstime, propagate, twoline2satrec, type SatRec } from "satellite.js";
import type { Lang } from "../contracts/ai";
import { translator, type Translate } from "../i18n";

export interface TleRecord {
  name: string;
  norad: number;
  line1: string;
  line2: string;
}

export interface SatPosition {
  lat: number;
  lng: number;
  altKm: number;
  speedKmS: number;
}

const EARTH_RADIUS_KM = 6371;
/** 지구본 위 위성 표시 높이 상한 (지구 반지름 = 1). 정지궤도(약 5.6)를 그대로 그리면 카메라 뒤로 간다 */
export const MAX_DISPLAY_ALTITUDE = 0.6;

/** 잔해(DEB)·로켓 몸체(R/B)는 위성이 아니므로 뺀다 */
const isJunk = (name: string) => /\b(DEB|R\/B)\b/.test(name);

/** 3줄(이름, 1행, 2행) 형식 TLE 텍스트 → 위성 목록. 형식이 틀린 묶음은 건너뛴다. */
export function parseTle(text: string): TleRecord[] {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() !== "");
  const out: TleRecord[] = [];
  for (let i = 0; i + 2 < lines.length; ) {
    const [name, l1, l2] = [lines[i].trim(), lines[i + 1], lines[i + 2]];
    const valid = l1?.startsWith("1 ") && l2?.startsWith("2 ") && l1.length >= 69 && l2.length >= 69;
    if (!valid) {
      i += 1;
      continue;
    }
    const norad = Number(l1.slice(2, 7));
    if (!isJunk(name) && Number.isFinite(norad) && norad === Number(l2.slice(2, 7))) out.push({ name, norad, line1: l1, line2: l2 });
    i += 3;
  }
  return out;
}

/** 궤도 자료가 2시간마다 바뀌어도 쌓이지 않게 상한을 둔다 (넘치면 비우고 다시 만든다) */
const MAX_SATRECS = 200;
const satrecs = new Map<string, SatRec>();
function satrecOf(t: Pick<TleRecord, "line1" | "line2">): SatRec {
  const key = t.line1 + t.line2;
  let s = satrecs.get(key);
  if (!s) {
    if (satrecs.size >= MAX_SATRECS) satrecs.clear();
    s = twoline2satrec(t.line1, t.line2);
    satrecs.set(key, s);
  }
  return s;
}

/** `date` 시각의 위성 위치. 궤도 자료로 계산할 수 없으면(오래됐거나 깨짐) null */
export function satPosition(t: Pick<TleRecord, "line1" | "line2">, date: Date): SatPosition | null {
  const pv = propagate(satrecOf(t), date);
  if (!pv || !pv.position || typeof pv.position === "boolean") return null;
  const geo = eciToGeodetic(pv.position, gstime(date));
  const v = pv.velocity;
  const pos = { lat: degreesLat(geo.latitude), lng: degreesLong(geo.longitude), altKm: geo.height, speedKmS: v ? Math.hypot(v.x, v.y, v.z) : NaN };
  return Object.values(pos).every(Number.isFinite) ? pos : null;
}

/** 지구본 표시 높이(지구 반지름 = 1). 낮은 궤도는 실제 비율, 먼 궤도는 상한 안으로 부드럽게 줄인다 */
export function displayAltitude(altKm: number): number {
  const real = altKm / EARTH_RADIUS_KM;
  const knee = 0.3;
  if (real <= knee) return real;
  // knee 위로는 상한에 가까워지도록 압축 (순서는 유지)
  const extra = real - knee;
  return knee + (MAX_DISPLAY_ALTITUDE - knee) * (extra / (extra + 1));
}

const KNOWN: [RegExp, (m: RegExpMatchArray, t: Translate) => string][] = [
  [/^ISS\b/, (_m, t) => t("국제우주정거장", "International Space Station")],
  [/^CSS\b/, (_m, t) => t("톈궁 우주정거장", "Tiangong space station")],
  [/^HST$/, (_m, t) => t("허블 우주망원경", "Hubble Space Telescope")],
  [/^GEO-KOMPSAT-(\w+)/, (m, t) => t(`천리안 ${m[1]}호`, `Chollian ${m[1]}`)],
  [/^ARIRANG-(\w+)/, (m, t) => t(`아리랑 ${m[1]}호`, `Arirang ${m[1]}`)],
  [/^KOMPSAT-(\w+)/, (m, t) => t(`아리랑 ${m[1]}호`, `Arirang ${m[1]}`)],
];

/** 지구본에 그릴 3D 모형 종류 (실제 위성 모양을 본뜬 단순 모형) */
export type SatelliteModel = "iss" | "tiangong" | "hubble" | "geostationary" | "earth-observation" | "generic";

export function satelliteModel(name: string): SatelliteModel {
  if (/^ISS\b/.test(name)) return "iss";
  if (/^CSS\b/.test(name)) return "tiangong";
  if (/^HST$/.test(name)) return "hubble";
  if (/^GEO-KOMPSAT/.test(name)) return "geostationary";
  if (/KOMPSAT|^ARIRANG/.test(name)) return "earth-observation";
  return "generic";
}

/** 한국 위성(아리랑·천리안) — 지구본에서 주황 빛으로 구분 */
export const isKoreanSatellite = (name: string) => /KOMPSAT|^ARIRANG/.test(name);

/** 화면에 쓸 이름 (표시 언어). 모르는 위성은 원래 이름 */
export function satelliteLabel(name: string, lang: Lang = "ko"): string {
  const t = translator(lang);
  for (const [re, fmt] of KNOWN) {
    const m = name.match(re);
    if (m) return fmt(m, t);
  }
  return name;
}

/** 서버가 보낸 위성 묶음 이름(lib/layers/service.ts SATELLITE_QUERIES, 한국어) → 표시 언어 */
const GROUP_EN: Record<string, string> = {
  국제우주정거장: "International Space Station",
  "톈궁 우주정거장": "Tiangong space station",
  "허블 우주망원경": "Hubble Space Telescope",
  "한국 위성(아리랑·천리안)": "Korean satellites (Arirang, Chollian)",
};
export const satelliteGroupLabel = (group: string, lang: Lang) => (lang === "en" ? (GROUP_EN[group] ?? group) : group);
