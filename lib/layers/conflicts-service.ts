import "server-only";
// 분쟁 지역 레이어: UCDP API를 서버에서 불러 12시간 캐시한다 (모든 회원이 나눠 씀 — 하루 5,000회 한도와 무관하게 몇 번만 부른다).
// 토큰(UCDP_ACCESS_TOKEN)은 서버에만 둔다. 토큰이 없거나 실패하면 그대로 알린다(가짜 값 없음).
// 자료: UCDP/PRIO Armed Conflict Dataset(연간) + UCDP GED 후보판(월간). 라이선스 CC BY 4.0 — 화면·출처 화면에 출처를 적는다.
import { ApiError } from "../api/http";
import { cached } from "./cache";
import {
  acdYearOf,
  clusterEvents,
  eventsFrom,
  parseAcdWars,
  parseGedEvents,
  resultRows,
  warCountries,
  type ConflictEvent,
  type ConflictPoint,
  type WarConflict,
} from "./conflicts";
import { offline, offlineError, UA } from "./service";

const API = "https://ucdpapi.pcr.uu.se/api";
/** 연간 분쟁 자료 판 (26.1 = 2025년까지). 새 판이 나오면 환경 변수로 바꾼다 (docs/RUNBOOK.md) */
const DEFAULT_ACD_VERSION = "26.1";
/** 최근 사건 후보판: 분기판(1~9월) + 월간판(10월). 매달 새 판이 나오므로 환경 변수로 바꾼다 */
const DEFAULT_CANDIDATE_VERSIONS = "26.01.26.09,26.0.10";
const PAGE_SIZE = 1000;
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
  /** 전쟁 목록 (UCDP 원문 이름, 영어) */
  wars: WarConflict[];
  /** 나라 → 걸린 전쟁 번호 */
  countries: { code: string; wars: number[] }[];
  /** 연간 자료 판과 연도 (예: 26.1, 2025) */
  acd: { version: string; year: number };
  /** 최근 전투 지점 (1° 칸으로 묶음) */
  points: ConflictPoint[];
  events: {
    versions: string[];
    /** 보여 주는 기간: from(오늘-90일) ~ 받은 자료의 마지막 날 */
    from: string;
    to: string | null;
    count: number;
    /** 최근 사건 자료를 못 받았으면 이유 (전쟁 나라 칠하기는 그대로 보여 준다) */
    error: string | null;
  };
  /** 지도에 칠할 수 없는 나라 번호 (감추지 않고 알린다) */
  unmapped: number[];
  fetchedAt: string;
}

async function ucdp(resource: string, version: string, params: Record<string, string>, page: number): Promise<unknown> {
  const q = new URLSearchParams({ pagesize: String(PAGE_SIZE), page: String(page), ...params });
  const res = await fetch(`${API}/${resource}/${encodeURIComponent(version)}?${q}`, {
    headers: { ...UA, "x-ucdp-access-token": token()! },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (res.status === 401 || res.status === 403) throw new ApiError(502, "UPSTREAM_ERROR", `UCDP가 접근 토큰을 거절했습니다 (HTTP ${res.status}). UCDP_ACCESS_TOKEN을 확인하세요.`, false);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** 모든 쪽을 차례로 받는다 (TotalPages 기준, 최대 MAX_PAGES) */
async function allRows(resource: string, version: string, params: Record<string, string>): Promise<Record<string, unknown>[]> {
  const first = await ucdp(resource, version, params, 1);
  const rows = [...resultRows(first)];
  const total = Math.min(Number((first as { TotalPages?: unknown }).TotalPages) || 1, MAX_PAGES);
  for (let page = 2; page <= total; page++) rows.push(...resultRows(await ucdp(resource, version, params, page)));
  return rows;
}

const loadConflicts = cached<ConflictsResponse>(12 * 3600_000, 10 * 60_000, async () => {
  const version = acdVersion();
  const year = acdYearOf(version);
  let wars: WarConflict[];
  let unmapped: number[];
  try {
    ({ wars, unmapped } = parseAcdWars({ Result: await allRows("ucdpprioconflict", version, { Year: String(year) }) }, year));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "UPSTREAM_ERROR", `UCDP 분쟁 자료를 받지 못했습니다 (${e instanceof Error ? e.message : e})`, true);
  }

  // 최근 전투 지점: 실패해도 전쟁 나라 칠하기는 보여 주고, 실패를 알린다
  const today = new Date();
  const from = eventsFrom(today);
  const versions = candidateVersions();
  const warIds = new Set(wars.map((w) => w.id));
  let events: ConflictEvent[] = [];
  let eventsError: string | null = null;
  if (warIds.size) {
    try {
      for (const v of versions) {
        const rows = await allRows("gedevents", v, { TypeOfViolence: "1", StartDate: from });
        events.push(...parseGedEvents({ Result: rows }, warIds, today));
      }
      // 분기판과 월간판이 겹치면 같은 사건이 두 번 올 수 있다
      const seen = new Set<number>();
      events = events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
    } catch (e) {
      events = [];
      eventsError = e instanceof Error ? e.message : String(e);
    }
  }
  const to = events.reduce<string | null>((m, e) => (m === null || e.date > m ? e.date : m), null);
  return {
    source: "UCDP",
    wars,
    countries: [...warCountries(wars)].map(([code, ids]) => ({ code, wars: ids })),
    acd: { version, year },
    points: clusterEvents(events),
    events: { versions, from, to, count: events.length, error: eventsError },
    unmapped,
    fetchedAt: today.toISOString(),
  };
});

export async function getConflicts(): Promise<ConflictsResponse> {
  if (offline()) throw offlineError();
  if (!token()) throw new ApiError(503, "CONFLICTS_NOT_CONFIGURED", "UCDP 접근 토큰이 설정되지 않았습니다 (UCDP_ACCESS_TOKEN). 토큰은 UCDP에 이메일로 신청합니다.");
  return loadConflicts();
}
