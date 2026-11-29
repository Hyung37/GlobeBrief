import "server-only";
// 분쟁·폭력 레이어: UCDP API를 서버에서 불러 12시간 캐시한다 (모든 회원이 나눠 씀 — 하루 5,000회 한도와 무관하게 몇 번만 부른다).
// 토큰(UCDP_ACCESS_TOKEN)은 서버에만 둔다. 토큰이 없거나 실패하면 그대로 알린다(가짜 값 없음).
// 자료: UCDP Country-Year Dataset on Organized Violence(연간, 나라 색) + UCDP GED 후보판(월간, 최근 사건 점).
// 라이선스 CC BY 4.0 — 화면·출처 화면에 출처를 적는다.
import { ApiError } from "../api/http";
import { cached, shared } from "./cache";
import {
  acdYearOf,
  clusterEvents,
  countEventsByCountry,
  eventsFrom,
  isMappable,
  parseCountryYear,
  parseGedEvents,
  resultRows,
  VIOLENCE_TYPES,
  type ConflictEvent,
  type ConflictPoint,
  type CountryViolence,
  type ViolenceType,
} from "./conflicts";
import { offline, offlineError, UA } from "./service";

const API = "https://ucdpapi.pcr.uu.se/api";
/** 연간 분쟁 자료 판 (26.1 = 2025년까지). 새 판이 나오면 환경 변수로 바꾼다 (docs/RUNBOOK.md) */
const DEFAULT_ACD_VERSION = "26.1";
/** 최근 사건 후보판: 분기판(1~9월) + 월간판(10월). 매달 새 판이 나오므로 환경 변수로 바꾼다 */
const DEFAULT_CANDIDATE_VERSIONS = "26.01.26.09,26.0.10";
const PAGE_SIZE = 1000;
/**
 * 한 번 요청에 기다리는 시간. UCDP는 1,000건 한 쪽에 20~50초 걸린다 (2026-11-28·29 실측 — 예전 20초는 자주 끊겼다).
 * 배포 함수 한도(app/api/layers/conflicts/route.ts maxDuration 60초)보다 짧게 둬서, 늦으면 플랫폼 시간 초과 대신
 * 나라 칠하기 + 한국어 오류가 먼저 뜨게 한다 (나라 자료와 최근 사건은 동시에 받는다).
 */
export const REQUEST_TIMEOUT_MS = 50_000;
/** 사건(GED)은 앞의 이 쪽 수를 동시에 받는다 (보통 판마다 2~3쪽). 나라별 연간 자료는 1쪽 */
const EVENT_PAGES_AT_ONCE = 4;
/** 판 하나에서 받을 최대 쪽 수 (예상보다 자료가 많아도 호출이 끝없이 늘지 않게) */
const MAX_PAGES = 30;

const acdVersion = () => process.env.UCDP_ACD_VERSION?.trim() || DEFAULT_ACD_VERSION;
const candidateVersions = () =>
  (process.env.UCDP_CANDIDATE_VERSIONS?.trim() || DEFAULT_CANDIDATE_VERSIONS)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
const token = () => process.env.UCDP_ACCESS_TOKEN?.trim() || null;

export interface ConflictsResponse {
  source: "UCDP";
  /** 연간 자료 판과 연도 (예: 26.1, 2025) */
  version: string;
  year: number;
  /** 그 해 조직적 폭력 사망 25명 이상인 나라 (단계·종류별 사망자·분쟁 이름) */
  countries: CountryViolence[];
  /** 최근 사건 지점 (1° 칸 × 종류로 묶음) */
  points: ConflictPoint[];
  events: {
    versions: string[];
    /** 보여 주는 기간: from(오늘-90일) ~ 받은 자료의 마지막 날 */
    from: string;
    to: string | null;
    /** 받은 사건 수·사망자 합계 (UCDP 최선 추정치) — 전체와 종류별 */
    count: number;
    deaths: number;
    byType: Record<ViolenceType, { count: number; deaths: number }>;
    /** 위치가 나라 단위로만 알려져 점으로 그리지 않은 사건 (세기는 하되 감추지 않고 알린다) */
    countryLevel: { count: number; deaths: number };
    /** 최근 사건 자료를 못 받았으면 이유 (나라 칠하기는 그대로 보여 준다) */
    error: string | null;
    /** 나라별 최근 사건 수·사망자 (나라 단위 위치 사건 포함). 못 받았으면 null — 0건과 구분한다 */
    byCountry: Record<string, { count: number; deaths: number }> | null;
  };
  /** 지도에 칠할 수 없는 나라 번호 (감추지 않고 알린다) */
  unmapped: number[];
  fetchedAt: string;
}

async function ucdp(resource: string, version: string, params: Record<string, string>, page: number): Promise<unknown> {
  const q = new URLSearchParams({ pagesize: String(PAGE_SIZE), page: String(page), ...params });
  let res: Response;
  try {
    res = await fetch(`${API}/${resource}/${encodeURIComponent(version)}?${q}`, {
      headers: { ...UA, "x-ucdp-access-token": token()! },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"))
      throw new Error(`UCDP 응답이 ${REQUEST_TIMEOUT_MS / 1000}초 안에 오지 않아 시간 초과 (UCDP 서버가 느림 — 잠시 뒤 다시 받습니다)`);
    throw new Error(`UCDP에 연결하지 못했습니다 (${e instanceof Error ? e.message : e})`);
  }
  if (res.status === 401 || res.status === 403) throw new ApiError(502, "UPSTREAM_ERROR", `UCDP가 접근 토큰을 거절했습니다 (HTTP ${res.status}). UCDP_ACCESS_TOKEN을 확인하세요.`, false);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 모든 쪽을 받는다 (TotalPages 기준, 최대 MAX_PAGES). 앞의 `atOnce`쪽은 동시에 받고(범위 밖 쪽은 빈 결과라 버린다),
 * 그보다 많으면 나머지도 동시에 받는다 — UCDP는 쪽마다 20~30초라 차례로 받으면 너무 느리다.
 * UCDP 쪽 번호는 **0부터** 시작한다 (2026-11-27 실제 응답으로 확인: page=0이 첫 쪽, page=1은 두 번째 쪽 — 한 쪽짜리 자료면 비어 있음).
 */
async function allRows(resource: string, version: string, params: Record<string, string>, atOnce = 1): Promise<Record<string, unknown>[]> {
  const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  const head = await Promise.all(range(0, atOnce).map((p) => ucdp(resource, version, params, p)));
  const total = Math.min(Number((head[0] as { TotalPages?: unknown }).TotalPages) || 1, MAX_PAGES);
  const rest = await Promise.all(range(atOnce, total).map((p) => ucdp(resource, version, params, p)));
  return [...head.slice(0, total), ...rest].flatMap((body) => resultRows(body));
}

/** 나라별 연간 폭력 — 모든 서버가 함께 쓰는 캐시(12시간). 판(v3)은 응답 모양이 바뀔 때 올린다 */
const loadCountries = shared(`layers:conflicts:countries:v3:${acdVersion()}`, 12 * 3600, async () => {
  const version = acdVersion();
  const year = acdYearOf(version);
  try {
    const { countries, unmapped } = parseCountryYear({ Result: await allRows("organizedviolencecy", version, { Year: String(year) }) }, year);
    return { version, year, countries, unmapped };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "UPSTREAM_ERROR", `UCDP 나라별 폭력 자료를 받지 못했습니다 (${e instanceof Error ? e.message : e})`, true);
  }
});

const sum = (list: ConflictEvent[]) => ({ count: list.length, deaths: list.reduce((s, e) => s + e.deaths, 0) });

/** 최근 사건을 화면에 쓸 모양으로 줄인 것 (사건 원본 수천 건을 그대로 저장하면 공유 캐시 한 칸 한도 2MB에 가까워진다) */
type EventsSummary = Omit<ConflictsResponse["events"], "versions" | "error"> & { points: ConflictPoint[] };

/** 최근 사건(세 종류) — 따로 캐시해서, 이것만 실패해도 나라 칠하기는 보여 준다 (실패는 저장되지 않음) */
const loadEvents = shared(`layers:conflicts:events:v5:${candidateVersions().join(",")}`, 12 * 3600, async (): Promise<EventsSummary> => {
  const today = new Date();
  const from = eventsFrom(today);
  // 판(분기판·월간판)도 동시에 받는다
  const perVersion = await Promise.all(candidateVersions().map((v) => allRows("gedevents", v, { StartDate: from }, EVENT_PAGES_AT_ONCE)));
  let events: ConflictEvent[] = perVersion.flatMap((rows) => parseGedEvents({ Result: rows }, today));
  // 분기판과 월간판이 겹치면 같은 사건이 두 번 올 수 있다
  const seen = new Set<number>();
  events = events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  return summarizeEvents(events, from);
});

function summarizeEvents(events: ConflictEvent[], from: string): EventsSummary {
  return {
    from,
    to: events.reduce<string | null>((m, e) => (m === null || e.date > m ? e.date : m), null),
    ...sum(events),
    byType: Object.fromEntries(VIOLENCE_TYPES.map((t) => [t, sum(events.filter((e) => e.violence === t))])) as ConflictsResponse["events"]["byType"],
    countryLevel: sum(events.filter((e) => !isMappable(e))),
    byCountry: countEventsByCountry(events),
    points: clusterEvents(events.filter(isMappable)),
  };
}

// 서버 메모리는 짧게(10분): 자료는 공유 캐시에 있고, 최근 사건 실패가 한 서버에 오래 남지 않게
const loadConflicts = cached<ConflictsResponse>(10 * 60_000, 10 * 60_000, async () => {
  // 최근 사건을 먼저 시작해 두고 나라 자료와 동시에 받는다 (차례로 받으면 첫 로딩이 함수 한도 60초에 걸렸다, 2026-11-29)
  const eventsLoad = loadEvents().then(
    (summary) => ({ summary, error: null as string | null }),
    (e: unknown) => ({ summary: summarizeEvents([], eventsFrom(new Date())), error: e instanceof Error ? e.message : String(e) }),
  );
  const { version, year, countries, unmapped } = await loadCountries();
  const versions = candidateVersions();
  const { summary, error: eventsError } = await eventsLoad;
  const { points, byCountry, ...counts } = summary;
  return {
    source: "UCDP",
    version,
    year,
    countries,
    points,
    // 못 받았으면 나라별 수는 null (0건과 구분)
    events: { versions, ...counts, error: eventsError, byCountry: eventsError ? null : byCountry },
    unmapped,
    fetchedAt: new Date().toISOString(),
  };
});

export async function getConflicts(): Promise<ConflictsResponse> {
  if (offline()) throw offlineError();
  if (!token()) throw new ApiError(503, "CONFLICTS_NOT_CONFIGURED", "UCDP 접근 토큰이 설정되지 않았습니다 (UCDP_ACCESS_TOKEN). 토큰은 UCDP에 이메일로 신청합니다.");
  return loadConflicts();
}
