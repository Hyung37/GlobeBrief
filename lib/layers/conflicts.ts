// 분쟁·폭력 레이어: UCDP 자료 해석 (서버·화면 공용, 외부 호출 없음). 2026-11-27 기준 변경:
//  - 나라 색 = 그 해(UCDP 연간 자료) 조직적 폭력 사망자 합계의 단계. 분류·사망자 추정은 UCDP, 단계 구간(25·100·1,000·10,000)은 GlobeBrief가 정함.
//    자료: UCDP Country-Year Dataset on Organized Violence(organizedviolencecy) — 국가 분쟁(sb)·무장 단체끼리(ns)·민간인 대상(os) 사망자(best).
//  - 점 = 최근 90일 사건(UCDP GED 후보판), 세 종류 모두. 종류마다 색이 다르다. 위치가 나라 단위로만 알려진 사건은 점으로 그리지 않는다.
// 나라는 Gleditsch–Ward 번호(country_id)로 칠한다.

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

/** 최근 사건을 보여 주는 기간(일) */
export const CONFLICT_EVENT_DAYS = 90;
/** 지점을 묶는 칸 크기(도) — 수천 건을 화면에 그대로 그리지 않게 */
export const CLUSTER_DEG = 1;

/** 연간 자료 판 번호의 마지막 자료 연도: "26.1" → 2025 (설명서: 26.1판은 1946–2025) */
export function acdYearOf(version: string): number {
  const m = /^(\d{2})\.\d+$/.exec(version.trim());
  if (!m) throw new Error(`UCDP 판 번호 형식이 아닙니다: ${version}`);
  return 2000 + Number(m[1]) - 1;
}

/** UCDP의 조직적 폭력 세 종류: 국가가 낀 분쟁(state-based) · 무장 단체끼리(non-state) · 민간인 대상(one-sided) */
export type ViolenceType = "state" | "nonstate" | "onesided";
export const VIOLENCE_TYPES: ViolenceType[] = ["state", "nonstate", "onesided"];
const TYPE_BY_CODE: Record<number, ViolenceType> = { 1: "state", 2: "nonstate", 3: "onesided" };

/** 사망자 규모 단계의 아래 경계 (GlobeBrief가 정한 구간). 1단계 25~99 · 2단계 100~999 · 3단계 1,000~9,999 · 4단계 10,000 이상 */
export const DEATH_TIERS = [25, 100, 1000, 10000] as const;
export type DeathTier = 0 | 1 | 2 | 3 | 4;
export const tierOf = (deaths: number): DeathTier => DEATH_TIERS.filter((t) => deaths >= t).length as DeathTier;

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
/** "A - B; C - D" → ["A - B", "C - D"] ("NO_DYAD"는 없음) */
const dyads = (v: unknown): string[] =>
  str(v)
    .split(";")
    .map((x) => x.trim())
    .filter((x) => x && x !== "NO_DYAD");

export interface CountryViolence {
  /** ISO alpha-2 */
  code: string;
  tier: DeathTier;
  /** UCDP 최선 추정 사망자(best) — 종류별과 합계 */
  deaths: Record<ViolenceType, number> & { total: number };
  /** 그 해 분쟁 이름 (UCDP 원문, 영어) */
  names: Record<ViolenceType, string[]>;
}

/** 그 해(`year`) 나라별 조직적 폭력. 1단계(25명) 이상만, 사망자가 많은 나라부터. 지도에 없는 나라 번호는 `unmapped`로 알린다 */
export function parseCountryYear(body: unknown, year: number): { countries: CountryViolence[]; unmapped: number[] } {
  const countries: CountryViolence[] = [];
  const unmapped = new Set<number>();
  for (const r of resultRows(body)) {
    const gw = num(r.country_id);
    const y = num(r.year);
    if (gw === null || y === null || !("sb_total_deaths_best" in r))
      throw new Error("UCDP 나라별 폭력 자료 형식이 아닙니다 (country_id·year·sb_total_deaths_best)");
    if (y !== year) continue;
    const deaths = {
      state: Math.max(0, num(r.sb_total_deaths_best) ?? 0),
      nonstate: Math.max(0, num(r.ns_total_deaths_best) ?? 0),
      onesided: Math.max(0, num(r.os_total_deaths_best) ?? 0),
    };
    const total = deaths.state + deaths.nonstate + deaths.onesided;
    const tier = tierOf(total);
    if (!tier) continue;
    const code = gwToIso2(gw);
    if (!code) {
      unmapped.add(gw);
      continue;
    }
    countries.push({
      code,
      tier,
      deaths: { ...deaths, total },
      names: { state: dyads(r.sb_dyad_names), nonstate: dyads(r.ns_dyad_names), onesided: dyads(r.os_dyad_names) },
    });
  }
  countries.sort((a, b) => b.deaths.total - a.deaths.total);
  return { countries, unmapped: [...unmapped].sort((a, b) => a - b) };
}

export interface ConflictEvent {
  id: number;
  conflictId: number;
  conflictName: string;
  /** 사건이 일어난 나라 (GED country_id → ISO alpha-2). 지도에 없는 번호면 null */
  country: string | null;
  violence: ViolenceType;
  lat: number;
  lng: number;
  /** UCDP 최선 추정 사망자 수(best) */
  deaths: number;
  /** 사건이 끝난 날 (YYYY-MM-DD) */
  date: string;
  /** 위치 정확도 (UCDP where_prec: 1 정확 … 5 넓은 지역, 6 나라 단위, 7 공해·영공). 모르면 null */
  wherePrec: number | null;
}

/** 지도에 점으로 그릴 만큼 위치가 알려진 사건 (나라 단위 이상은 나라 한가운데 큰 점이 되어 오해를 부른다) */
export const MAX_MAPPABLE_WHERE_PREC = 5;
export const isMappable = (e: Pick<ConflictEvent, "wherePrec">) => e.wherePrec !== null && e.wherePrec <= MAX_MAPPABLE_WHERE_PREC;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** 최근 사건의 시작 날짜 (오늘에서 CONFLICT_EVENT_DAYS일 전) */
export const eventsFrom = (today: Date) => isoDay(new Date(today.getTime() - CONFLICT_EVENT_DAYS * 86400_000));

/** GED 사건 중 세 종류(1·2·3), 최근 기간만, 좌표가 맞는 것만 */
export function parseGedEvents(body: unknown, today: Date): ConflictEvent[] {
  const from = eventsFrom(today);
  const out: ConflictEvent[] = [];
  for (const r of resultRows(body)) {
    const violence = TYPE_BY_CODE[num(r.type_of_violence) ?? 0];
    if (!violence) continue;
    const date = str(r.date_end);
    if (!/^\d{4}-\d{2}-\d{2}/.test(date) || date.slice(0, 10) < from) continue;
    const lat = num(r.latitude);
    const lng = num(r.longitude);
    if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    // 사건 번호가 없으면 겹침 제거(번호 기준)를 할 수 없어 뺀다 (예전엔 모두 0이 되어 하나만 남았다)
    const id = num(r.id);
    if (id === null) continue;
    out.push({
      id,
      conflictId: num(r.conflict_new_id) ?? 0,
      conflictName: str(r.conflict_name),
      country: gwToIso2(num(r.country_id) ?? -1),
      violence,
      lat,
      lng,
      deaths: Math.max(0, num(r.best) ?? 0),
      date: date.slice(0, 10),
      wherePrec: num(r.where_prec),
    });
  }
  return out;
}

/** 나라별 최근 사건 수·사망자. 위치가 나라 단위로만 알려진 사건도 그 나라 사건이므로 센다 */
export function countEventsByCountry(events: ConflictEvent[]): Record<string, { count: number; deaths: number }> {
  const out: Record<string, { count: number; deaths: number }> = {};
  for (const e of events) {
    if (!e.country) continue;
    const c = (out[e.country] ??= { count: 0, deaths: 0 });
    c.count += 1;
    c.deaths += e.deaths;
  }
  return out;
}

/** 나라 카드에 보여 줄 이름 수 (나머지는 "외 N건") */
export const CARD_NAMES = 2;

export interface ViolenceShare {
  type: ViolenceType;
  deaths: number;
  /** 그 나라 전체 사망자 중 비율 (0~1) */
  share: number;
  names: string[];
  /** 보여 주지 않은 분쟁 이름 수 */
  more: number;
}

/** 나라 카드(말풍선·고정 카드)의 종류별 줄: 범례 순서, 사망자가 있는 종류만 */
export function violenceBreakdown(v: CountryViolence): ViolenceShare[] {
  return VIOLENCE_TYPES.filter((type) => v.deaths[type] > 0).map((type) => ({
    type,
    deaths: v.deaths[type],
    share: v.deaths.total > 0 ? v.deaths[type] / v.deaths.total : 0,
    names: v.names[type].slice(0, CARD_NAMES),
    more: Math.max(0, v.names[type].length - CARD_NAMES),
  }));
}

export interface ConflictPoint {
  violence: ViolenceType;
  lat: number;
  lng: number;
  events: number;
  deaths: number;
  lastDate: string;
  conflictNames: string[];
}

/** 같은 칸(CLUSTER_DEG)·같은 종류의 사건을 합친다. 위치는 사건들의 평균. 사망자가 많은 곳부터 */
export function clusterEvents(events: ConflictEvent[]): ConflictPoint[] {
  const cells = new Map<string, { latSum: number; lngSum: number; p: ConflictPoint }>();
  for (const e of events) {
    const key = `${e.violence}:${Math.floor(e.lat / CLUSTER_DEG)}:${Math.floor(e.lng / CLUSTER_DEG)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { latSum: 0, lngSum: 0, p: { violence: e.violence, lat: 0, lng: 0, events: 0, deaths: 0, lastDate: e.date, conflictNames: [] } }));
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
