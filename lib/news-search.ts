// 뉴스 검색 (2026-11-28): 검색어가 기사 제목(원문·AI 번역 제목) 또는 본문(저장된 요약문)에 들어 있는 기사만.
// 본문은 회원만 읽을 수 있고(20261118140000_member_approval.sql) 화면으로는 보내지 않는다 — 서버에서 찾고 결과는 기사 목록으로만.

export const NEWS_QUERY_MAX = 50;
/** 한 곳에서 가져오는 후보 수 (최근 것부터) */
export const NEWS_SEARCH_CANDIDATES = 400;

/** 검색어 정리: 검색 문법(PostgREST or·like)을 깨는 글자를 빼고 공백을 정리. 비면 null */
export function cleanNewsQuery(raw: string | null | undefined): string | null {
  const s = (raw ?? "")
    .replace(/[,()"'\\%_*:]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NEWS_QUERY_MAX)
    .trim();
  return s || null;
}

/** 포함 검색 (대소문자 무시 ilike) */
export const likePattern = (q: string) => `%${q}%`;

export type SearchHit = { id: string; first_seen_at: string };
export type SearchCursor = { t: string; id: string };

const newer = (x: SearchHit, y: SearchHit) => (x.first_seen_at === y.first_seen_at ? (x.id < y.id ? 1 : -1) : x.first_seen_at < y.first_seen_at ? 1 : -1);
const after = (h: SearchHit, c: SearchCursor) => h.first_seen_at < c.t || (h.first_seen_at === c.t && h.id < c.id);

/**
 * 두 곳(본문·원문 제목 / 번역 제목)에서 찾은 기사를 합쳐 최근 수집 순으로 한 쪽만. 일반 목록과 같은 쪽 표시 방식.
 * 질의는 쪽 위치(cursor = 수집 시각, id)보다 오래된 것 중 각각 최신순(시각, id) NEWS_SEARCH_CANDIDATES개를 받는다.
 * `capped`: 그쪽 후보가 상한을 다 채웠다(더 오래된 것이 더 있을 수 있다) → 그쪽의 가장 오래된 후보보다 오래된 기사는
 * 이번 쪽에 넣지 않고 다음 쪽에서 이어 받는다. 예전에는 이걸 하지 않아 400개를 넘는 쪽의 기사가 빠지고
 * 검색이 일찍 "더 없음"으로 끝났다 (2026-11-29 코드 검토).
 */
export function pageSearchHits(
  a: SearchHit[],
  b: SearchHit[],
  cursor: SearchCursor | null,
  limit: number,
  capped: { a: boolean; b: boolean } = { a: false, b: false },
): { ids: string[]; next: SearchCursor | null } {
  const byId = new Map<string, SearchHit>();
  for (const h of [...a, ...b]) if (!byId.has(h.id)) byId.set(h.id, h);
  // 다 채운 쪽의 마지막(가장 오래된) 후보 — 이보다 오래된 기사는 그쪽에서 아직 못 받았을 수 있다
  const floors = [capped.a && a.length ? [...a].sort(newer).at(-1)! : null, capped.b && b.length ? [...b].sort(newer).at(-1)! : null].filter(
    (h): h is SearchHit => !!h,
  );
  const known = (h: SearchHit) => floors.every((f) => !after(h, { t: f.first_seen_at, id: f.id }));
  const sorted = [...byId.values()].sort(newer).filter((h) => (!cursor || after(h, cursor)) && known(h));
  const page = sorted.slice(0, limit);
  const last = page.at(-1);
  const more = sorted.length > limit || floors.length > 0;
  return { ids: page.map((h) => h.id), next: more && last ? { t: last.first_seen_at, id: last.id } : null };
}

/** 질의용: 쪽 위치(수집 시각, id)보다 오래된 행만 — PostgREST or 필터 (`(시각 < t) 또는 (시각 = t 이고 id < id)`) */
export const olderThan = (c: SearchCursor) => `first_seen_at.lt.${c.t},and(first_seen_at.eq.${c.t},id.lt.${c.id})`;
