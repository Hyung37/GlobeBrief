// 지구본에서 누른 지진·위성·비행기 카드에 보여 줄 값 (2026-11-27).
// 구분 기준은 출처 기관의 것을 그대로 쓴다(지진 = USGS). 자료에 없는 것은 지어내지 않는다(비행기 출발·도착 공항 등).
import type { Lang } from "../contracts/ai";
import { COUNTRY_LIST } from "../countries";

// ── 지진 ──

/** USGS 규모 구분 (earthquake.usgs.gov "Earthquake Magnitude Classes") */
export type MagnitudeClass = "light" | "moderate" | "strong" | "major" | "great";
export const magnitudeClass = (mag: number): MagnitudeClass =>
  mag >= 8 ? "great" : mag >= 7 ? "major" : mag >= 6 ? "strong" : mag >= 5 ? "moderate" : "light";
export const MAGNITUDE_LABEL: Record<MagnitudeClass, [string, string]> = {
  light: ["약한 지진", "Light"],
  moderate: ["중간 지진", "Moderate"],
  strong: ["강한 지진", "Strong"],
  major: ["대형 지진", "Major"],
  great: ["초대형 지진", "Great"],
};
export const MAGNITUDE_COLOR: Record<MagnitudeClass, string> = {
  light: "#fbbf24",
  moderate: "#fb923c",
  strong: "#f87171",
  major: "#dc2626",
  great: "#991b1b",
};
/** 카드의 규모 눈금 (피드가 4.5 이상) */
export const MAG_SCALE = { min: 4.5, max: 9 } as const;

/** USGS 깊이 구분: 얕은 0–70km · 중간 70–300km · 깊은 300–700km (얕을수록 지표 흔들림이 크다) */
export type DepthClass = "shallow" | "intermediate" | "deep";
export const depthClass = (km: number): DepthClass => (km < 70 ? "shallow" : km < 300 ? "intermediate" : "deep");
export const DEPTH_LABEL: Record<DepthClass, [string, string]> = {
  shallow: ["얕은 지진", "Shallow"],
  intermediate: ["중간 깊이", "Intermediate"],
  deep: ["깊은 지진", "Deep"],
};
/** 깊이 막대의 끝 (지진이 일어나는 가장 깊은 곳 약 700km) */
export const MAX_QUAKE_DEPTH_KM = 700;

/** USGS 수정 메르칼리 진도(MMI) 표의 흔들림·피해 구분 */
export type Shaking = "not-felt" | "weak" | "light" | "moderate" | "strong" | "very-strong" | "severe" | "violent" | "extreme";
export type Damage = "none" | "very-light" | "light" | "moderate" | "moderate-heavy" | "heavy" | "very-heavy";
const MMI_TABLE: { roman: string; shaking: Shaking; damage: Damage }[] = [
  { roman: "I", shaking: "not-felt", damage: "none" },
  { roman: "II", shaking: "weak", damage: "none" },
  { roman: "III", shaking: "weak", damage: "none" },
  { roman: "IV", shaking: "light", damage: "none" },
  { roman: "V", shaking: "moderate", damage: "very-light" },
  { roman: "VI", shaking: "strong", damage: "light" },
  { roman: "VII", shaking: "very-strong", damage: "moderate" },
  { roman: "VIII", shaking: "severe", damage: "moderate-heavy" },
  { roman: "IX", shaking: "violent", damage: "heavy" },
  { roman: "X+", shaking: "extreme", damage: "very-heavy" },
];
export const mmiInfo = (mmi: number) => MMI_TABLE[Math.min(Math.max(Math.round(mmi), 1), 10) - 1];
export const SHAKING_LABEL: Record<Shaking, [string, string]> = {
  "not-felt": ["느끼지 못함", "Not felt"],
  weak: ["약함", "Weak"],
  light: ["가벼움", "Light"],
  moderate: ["중간", "Moderate"],
  strong: ["강함", "Strong"],
  "very-strong": ["매우 강함", "Very strong"],
  severe: ["심함", "Severe"],
  violent: ["격렬함", "Violent"],
  extreme: ["극심함", "Extreme"],
};
export const DAMAGE_LABEL: Record<Damage, [string, string]> = {
  none: ["피해 없음", "no damage"],
  "very-light": ["아주 약한 피해", "very light damage"],
  light: ["약한 피해", "light damage"],
  moderate: ["중간 피해", "moderate damage"],
  "moderate-heavy": ["중간~큰 피해", "moderate to heavy damage"],
  heavy: ["큰 피해", "heavy damage"],
  "very-heavy": ["매우 큰 피해", "very heavy damage"],
};

// ── 위성 ──

/** TLE 2행에서 궤도 기울기와 하루 바퀴 수 (고정 칸: 9–16열 기울기, 53–63열 평균 운동) */
export function orbitOf(line2: string): { inclinationDeg: number; revsPerDay: number; periodMin: number } | null {
  if (!/^2 /.test(line2) || line2.length < 63) return null;
  const inclinationDeg = Number(line2.slice(8, 16));
  const revsPerDay = Number(line2.slice(52, 63));
  if (!Number.isFinite(inclinationDeg) || !Number.isFinite(revsPerDay) || revsPerDay <= 0) return null;
  return { inclinationDeg, revsPerDay, periodMin: 1440 / revsPerDay };
}

/** 궤도 높이 구분: 저궤도 < 2,000km · 정지궤도 35,786km(± 500) · 그 사이 중궤도 · 그 위 고궤도 */
export type OrbitClass = "leo" | "meo" | "geo" | "high";
export const GEO_ALT_KM = 35786;
export const orbitClass = (altKm: number): OrbitClass =>
  altKm < 2000 ? "leo" : Math.abs(altKm - GEO_ALT_KM) <= 500 ? "geo" : altKm < GEO_ALT_KM ? "meo" : "high";
export const ORBIT_LABEL: Record<OrbitClass, [string, string]> = {
  leo: ["저궤도", "Low Earth orbit"],
  meo: ["중궤도", "Medium Earth orbit"],
  geo: ["정지궤도", "Geostationary orbit"],
  high: ["고궤도", "High orbit"],
};

/** 위성 종류 (이름으로 아는 것만 — 모르면 null) */
export type SatelliteKind = "station" | "telescope" | "weather-geo" | "earth-observation";
export function satelliteKind(name: string): SatelliteKind | null {
  if (/^(ISS|CSS)\b/.test(name)) return "station";
  if (/^HST$/.test(name)) return "telescope";
  if (/^GEO-KOMPSAT/.test(name)) return "weather-geo";
  if (/KOMPSAT|^ARIRANG/.test(name)) return "earth-observation";
  return null;
}
export const SATELLITE_KIND_LABEL: Record<SatelliteKind, [string, string]> = {
  station: ["우주정거장", "Space station"],
  telescope: ["우주망원경", "Space telescope"],
  "weather-geo": ["기상·해양 관측(정지궤도)", "Weather & ocean (geostationary)"],
  "earth-observation": ["지구 관측", "Earth observation"],
};

// ── 비행기 ──

/** 주요 항공사 ICAO 코드 (편명 앞 세 글자). 표에 없으면 코드만 보여 준다 */
const AIRLINES: Record<string, [string, string]> = {
  KAL: ["대한항공", "Korean Air"],
  AAR: ["아시아나항공", "Asiana Airlines"],
  JNA: ["진에어", "Jin Air"],
  JJA: ["제주항공", "Jeju Air"],
  TWB: ["티웨이항공", "T'way Air"],
  ABL: ["에어부산", "Air Busan"],
  ASV: ["에어서울", "Air Seoul"],
  ESR: ["이스타항공", "Eastar Jet"],
  APZ: ["에어프레미아", "Air Premia"],
  JAL: ["일본항공", "Japan Airlines"],
  ANA: ["전일본공수", "All Nippon Airways"],
  CCA: ["중국국제항공", "Air China"],
  CES: ["중국동방항공", "China Eastern Airlines"],
  CSN: ["중국남방항공", "China Southern Airlines"],
  CPA: ["캐세이퍼시픽", "Cathay Pacific"],
  CAL: ["중화항공", "China Airlines"],
  EVA: ["에바항공", "EVA Air"],
  SIA: ["싱가포르항공", "Singapore Airlines"],
  THA: ["타이항공", "Thai Airways"],
  HVN: ["베트남항공", "Vietnam Airlines"],
  VJC: ["비엣젯항공", "VietJet Air"],
  PAL: ["필리핀항공", "Philippine Airlines"],
  MAS: ["말레이시아항공", "Malaysia Airlines"],
  AXM: ["에어아시아", "AirAsia"],
  QFA: ["콴타스", "Qantas"],
  ANZ: ["에어뉴질랜드", "Air New Zealand"],
  UAE: ["에미레이트항공", "Emirates"],
  QTR: ["카타르항공", "Qatar Airways"],
  ETD: ["에티하드항공", "Etihad Airways"],
  THY: ["터키항공", "Turkish Airlines"],
  SVA: ["사우디아", "Saudia"],
  AIC: ["에어인디아", "Air India"],
  IGO: ["인디고", "IndiGo"],
  ETH: ["에티오피아항공", "Ethiopian Airlines"],
  DLH: ["루프트한자", "Lufthansa"],
  AFR: ["에어프랑스", "Air France"],
  KLM: ["KLM 네덜란드항공", "KLM Royal Dutch Airlines"],
  BAW: ["영국항공", "British Airways"],
  VIR: ["버진애틀랜틱", "Virgin Atlantic"],
  IBE: ["이베리아항공", "Iberia"],
  ITY: ["ITA 항공", "ITA Airways"],
  SWR: ["스위스국제항공", "Swiss International Air Lines"],
  AUA: ["오스트리아항공", "Austrian Airlines"],
  SAS: ["스칸디나비아항공", "Scandinavian Airlines"],
  FIN: ["핀에어", "Finnair"],
  RYR: ["라이언에어", "Ryanair"],
  EZY: ["이지젯", "easyJet"],
  WZZ: ["위즈에어", "Wizz Air"],
  AFL: ["아에로플로트", "Aeroflot"],
  AAL: ["아메리칸항공", "American Airlines"],
  DAL: ["델타항공", "Delta Air Lines"],
  UAL: ["유나이티드항공", "United Airlines"],
  SWA: ["사우스웨스트항공", "Southwest Airlines"],
  JBU: ["제트블루", "JetBlue"],
  ASA: ["알래스카항공", "Alaska Airlines"],
  ACA: ["에어캐나다", "Air Canada"],
  WJA: ["웨스트젯", "WestJet"],
  AMX: ["아에로멕시코", "Aeroméxico"],
  AVA: ["아비앙카", "Avianca"],
  FDX: ["페덱스 (화물)", "FedEx Express (cargo)"],
  UPS: ["UPS 항공 (화물)", "UPS Airlines (cargo)"],
  CLX: ["카고룩스 (화물)", "Cargolux (cargo)"],
  GTI: ["아틀라스항공 (화물)", "Atlas Air (cargo)"],
};

/** 편명이 "영문 3자 + 숫자"(항공사 편명)일 때만 항공사로 본다 — 개인 비행기 등록번호(N12345 등)는 아님 */
export function airlineOf(callsign: string | null): { code: string; ko: string | null; en: string | null } | null {
  const m = callsign?.trim().toUpperCase().match(/^([A-Z]{3})\d/);
  if (!m) return null;
  const name = AIRLINES[m[1]];
  return { code: m[1], ko: name?.[0] ?? null, en: name?.[1] ?? null };
}

const COMPASS_KO = ["북", "북북동", "북동", "동북동", "동", "동남동", "남동", "남남동", "남", "남남서", "남서", "서남서", "서", "서북서", "북서", "북북서"];
const COMPASS_EN = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
/** 진행 방향(도) → 16방위 */
export const compass16 = (deg: number, lang: Lang) => (lang === "en" ? COMPASS_EN : COMPASS_KO)[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

export const feetFromM = (m: number) => m * 3.28084;
export const knotsFromMs = (ms: number) => ms * 1.943844;
/** 고도 막대의 끝 (여객기 순항 고도 상한 근처) */
export const MAX_CRUISE_ALT_M = 13000;

/** OpenSky가 쓰는 정식 국가 이름 → 지도 나라 이름과 다른 것들 */
const COUNTRY_ALIASES: Record<string, string> = {
  "republic of korea": "KR",
  "korea, republic of": "KR",
  "democratic people's republic of korea": "KP",
  "russian federation": "RU",
  "viet nam": "VN",
  "kingdom of the netherlands": "NL",
  "iran, islamic republic of": "IR",
  "iran (islamic republic of)": "IR",
  turkey: "TR",
  "czech republic": "CZ",
  "republic of moldova": "MD",
  "bolivia (plurinational state of)": "BO",
  "venezuela (bolivarian republic of)": "VE",
  "syrian arab republic": "SY",
  "lao people's democratic republic": "LA",
  "united republic of tanzania": "TZ",
  "democratic republic of the congo": "CD",
  congo: "CG",
  "the former yugoslav republic of macedonia": "MK",
  swaziland: "SZ",
  "cote d'ivoire": "CI",
  "côte d'ivoire": "CI",
  "brunei darussalam": "BN",
  "libyan arab jamahiriya": "LY",
  "kyrgyz republic": "KG",
  "slovak republic": "SK",
  "united states of america": "US",
  "united kingdom of great britain and northern ireland": "GB",
};
const BY_NAME = new Map(COUNTRY_LIST.map((c) => [c.name_en.toLowerCase(), c.code]));
/** 기체 등록 국가(OpenSky 영문 이름) → 지도 나라 코드. 모르면 null(국기 없이 이름만) */
export function flightCountryCode(name: string): string | null {
  const k = name.trim().toLowerCase();
  return COUNTRY_ALIASES[k] ?? BY_NAME.get(k) ?? null;
}
