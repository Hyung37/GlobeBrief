// 분쟁 지역 레이어: UCDP 자료 해석 (서버·화면 공용, 외부 호출 없음).
// "전쟁" 기준은 서비스가 정하지 않고 UCDP를 그대로 따른다 (2026-11-26 결정):
//   UCDP/PRIO Armed Conflict Dataset의 intensity_level 2 = "War: at least 1,000 battle-related deaths in a given year"
//   (국가가 한쪽 이상 당사자인 무력 분쟁, 설명서 v26.1 §2.1·변수표). 나라는 gwno_loc(Gleditsch–Ward 번호, 쉼표로 여러 개)로 칠한다.
// 최근 전투 지점은 UCDP GED 후보판(월간) 중 같은 분쟁(conflict_new_id)의 국가 관련 전투(type_of_violence 1)만.

/**
 * Gleditsch–Ward 나라 번호 → ISO 3166-1 alpha-2. UCDP/PRIO 설명서 v26.1 부록 1(1946년 이후 나라 목록) 기준.
 * ISO 숫자 코드와 다르다(예: 독일 GW 260 ↔ ISO 276). 없어진 나라는 지금 그 땅을 가진 나라로 (예: 남베트남 817 → VN).
 */
const GW_ISO2: Record<number, string> = {
  2: "US", 20: "CA", 31: "BS", 40: "CU", 41: "HT", 42: "DO", 51: "JM", 52: "TT", 53: "BB", 70: "MX", 80: "BZ",
  90: "GT", 91: "HN", 92: "SV", 93: "NI", 94: "CR", 95: "PA", 100: "CO", 101: "VE", 110: "GY", 115: "SR",
  130: "EC", 135: "PE", 140: "BR", 145: "BO", 150: "PY", 155: "CL", 160: "AR", 165: "UY",
  200: "GB", 205: "IE", 210: "NL", 211: "BE", 212: "LU", 220: "FR", 225: "CH", 230: "ES", 235: "PT",
  260: "DE", 265: "DE", 290: "PL", 305: "AT", 310: "HU", 315: "CZ", 316: "CZ", 317: "SK", 325: "IT", 338: "MT",
  339: "AL", 340: "RS", 341: "ME", 343: "MK", 344: "HR", 345: "RS", 346: "BA", 347: "XK", 349: "SI", 350: "GR",
  352: "CY", 355: "BG", 359: "MD", 360: "RO", 365: "RU", 366: "EE", 367: "LV", 368: "LT", 369: "UA", 370: "BY",
  371: "AM", 372: "GE", 373: "AZ", 375: "FI", 380: "SE", 385: "NO", 390: "DK", 395: "IS",
  402: "CV", 404: "GW", 411: "GQ", 420: "GM", 432: "ML", 433: "SN", 434: "BJ", 435: "MR", 436: "NE", 437: "CI",
  438: "GN", 439: "BF", 450: "LR", 451: "SL", 452: "GH", 461: "TG", 471: "CM", 475: "NG", 481: "GA", 482: "CF",
  483: "TD", 484: "CG", 490: "CD", 500: "UG", 501: "KE", 510: "TZ", 511: "TZ", 516: "BI", 517: "RW", 520: "SO",
  522: "DJ", 530: "ET", 531: "ER", 540: "AO", 541: "MZ", 551: "ZM", 552: "ZW", 553: "MW", 560: "ZA", 565: "NA",
  570: "LS", 571: "BW", 572: "SZ", 580: "MG", 581: "KM", 590: "MU", 600: "MA", 615: "DZ", 616: "TN", 620: "LY",
  625: "SD", 626: "SS", 630: "IR", 640: "TR", 645: "IQ", 651: "EG", 652: "SY", 660: "LB", 663: "JO", 666: "IL",
  670: "SA", 678: "YE", 680: "YE", 690: "KW", 692: "BH", 694: "QA", 696: "AE", 698: "OM",
  700: "AF", 701: "TM", 702: "TJ", 703: "KG", 704: "UZ", 705: "KZ", 710: "CN", 711: "CN", 712: "MN", 713: "TW",
  731: "KP", 732: "KR", 740: "JP", 750: "IN", 760: "BT", 770: "PK", 771: "BD", 775: "MM", 780: "LK", 781: "MV",
  790: "NP", 800: "TH", 811: "KH", 812: "LA", 816: "VN", 817: "VN", 820: "MY", 830: "SG", 835: "BN", 840: "PH",
  850: "ID", 860: "TL", 900: "AU", 910: "PG", 920: "NZ", 940: "SB", 950: "FJ",
};

export const gwToIso2 = (gw: number): string | null => GW_ISO2[gw] ?? null;

/** 최근 전투 지점을 보여 주는 기간(일) */
export const CONFLICT_EVENT_DAYS = 90;
/** 지점을 묶는 칸 크기(도) — 수천 건을 화면에 그대로 그리지 않게 */
export const CLUSTER_DEG = 1;

/** 연간 자료 판 번호의 마지막 자료 연도: "26.1" → 2025 (설명서: 26.1판은 1946–2025) */
export function acdYearOf(version: string): number {
  const m = /^(\d{2})\.\d+$/.exec(version.trim());
  if (!m) throw new Error(`UCDP 판 번호 형식이 아닙니다: ${version}`);
  return 2000 + Number(m[1]) - 1;
}

export type ConflictType = "extrasystemic" | "interstate" | "intrastate" | "internationalized";
const TYPES: Record<number, ConflictType> = { 1: "extrasystemic", 2: "interstate", 3: "intrastate", 4: "internationalized" };

export interface WarConflict {
  id: number;
  /** 정부가 다투는 나라 이름 (UCDP 원문, 영어) */
  location: string;
  /** 영토 분쟁이면 그 영토 이름 */
  territory: string | null;
  sideA: string;
  sideB: string;
  type: ConflictType;
  /** 칠할 나라 (ISO alpha-2) */
  countries: string[];
}

/** UCDP API 응답 껍데기: { TotalCount, TotalPages, Result: [...] } */
export function resultRows(body: unknown): Record<string, unknown>[] {
  const rows = (body as { Result?: unknown } | null)?.Result;
  if (!Array.isArray(rows)) throw new Error("UCDP 응답 형식이 아닙니다 (Result 없음)");
  return rows as Record<string, unknown>[];
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : v == null ? "" : String(v));

/** 그 해(`year`)의 전쟁만 고른다. 지도에 없는 나라 번호는 `unmapped`로 알린다 (지어내지 않음) */
export function parseAcdWars(body: unknown, year: number): { wars: WarConflict[]; unmapped: number[] } {
  const wars: WarConflict[] = [];
  const unmapped = new Set<number>();
  for (const r of resultRows(body)) {
    const id = num(r.conflict_id);
    const y = num(r.year);
    const intensity = num(r.intensity_level);
    if (id === null || y === null || intensity === null || typeof r.gwno_loc === "undefined")
      throw new Error("UCDP 분쟁 자료 형식이 아닙니다 (conflict_id·year·intensity_level·gwno_loc)");
    if (y !== year || intensity !== 2) continue;
    const countries: string[] = [];
    for (const part of str(r.gwno_loc).split(",")) {
      const gw = num(part.trim());
      if (gw === null) continue;
      const iso = gwToIso2(gw);
      if (!iso) unmapped.add(gw);
      else if (!countries.includes(iso)) countries.push(iso);
    }
    wars.push({
      id,
      location: str(r.location),
      territory: str(r.territory_name) || null,
      sideA: str(r.side_a),
      sideB: str(r.side_b),
      type: TYPES[num(r.type_of_conflict) ?? 0] ?? "intrastate",
      countries,
    });
  }
  return { wars, unmapped: [...unmapped].sort((a, b) => a - b) };
}

/** 나라 → 그 나라에 걸린 전쟁 번호들 */
export function warCountries(wars: WarConflict[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const w of wars) for (const c of w.countries) m.set(c, [...(m.get(c) ?? []), w.id]);
  return m;
}

export interface ConflictEvent {
  id: number;
  conflictId: number;
  conflictName: string;
  lat: number;
  lng: number;
  /** UCDP 최선 추정 사망자 수(best) */
  deaths: number;
  /** 사건이 끝난 날 (YYYY-MM-DD) */
  date: string;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** 최근 전투 지점의 시작 날짜 (오늘에서 CONFLICT_EVENT_DAYS일 전) */
export const eventsFrom = (today: Date) => isoDay(new Date(today.getTime() - CONFLICT_EVENT_DAYS * 86400_000));

/** GED 사건 중 전쟁(`warIds`)의 국가 관련 전투(type 1)만, 최근 기간만, 좌표가 맞는 것만 */
export function parseGedEvents(body: unknown, warIds: Set<number>, today: Date): ConflictEvent[] {
  const from = eventsFrom(today);
  const out: ConflictEvent[] = [];
  for (const r of resultRows(body)) {
    if (num(r.type_of_violence) !== 1) continue;
    const conflictId = num(r.conflict_new_id);
    if (conflictId === null || !warIds.has(conflictId)) continue;
    const date = str(r.date_end);
    if (!/^\d{4}-\d{2}-\d{2}/.test(date) || date.slice(0, 10) < from) continue;
    const lat = num(r.latitude);
    const lng = num(r.longitude);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    out.push({ id: num(r.id) ?? 0, conflictId, conflictName: str(r.conflict_name), lat, lng, deaths: Math.max(0, num(r.best) ?? 0), date: date.slice(0, 10) });
  }
  return out;
}

export interface ConflictPoint {
  lat: number;
  lng: number;
  events: number;
  deaths: number;
  lastDate: string;
  conflictNames: string[];
}

/** 같은 칸(CLUSTER_DEG)의 사건을 합친다. 위치는 사건들의 평균. 사망자가 많은 곳부터 */
export function clusterEvents(events: ConflictEvent[]): ConflictPoint[] {
  const cells = new Map<string, { latSum: number; lngSum: number; p: ConflictPoint }>();
  for (const e of events) {
    const key = `${Math.floor(e.lat / CLUSTER_DEG)}:${Math.floor(e.lng / CLUSTER_DEG)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { latSum: 0, lngSum: 0, p: { lat: 0, lng: 0, events: 0, deaths: 0, lastDate: e.date, conflictNames: [] } }));
    c.latSum += e.lat;
    c.lngSum += e.lng;
    c.p.events += 1;
    c.p.deaths += e.deaths;
    if (e.date > c.p.lastDate) c.p.lastDate = e.date;
    if (e.conflictName && !c.p.conflictNames.includes(e.conflictName)) c.p.conflictNames.push(e.conflictName);
  }
  return [...cells.values()]
    .map(({ latSum, lngSum, p }) => ({ ...p, lat: latSum / p.events, lng: lngSum / p.events }))
    .sort((a, b) => b.deaths - a.deaths || b.events - a.events);
}
