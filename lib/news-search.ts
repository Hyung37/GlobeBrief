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

/** 두 곳(본문·원문 제목 / 번역 제목)에서 찾은 기사를 합쳐 최근 수집 순으로 한 쪽만. 일반 목록과 같은 쪽 표시 방식 */
export function pageSearchHits(a: SearchHit[], b: SearchHit[], cursor: SearchCursor | null, limit: number): { ids: string[]; next: SearchCursor | null } {
  const byId = new Map<string, SearchHit>();
  for (const h of [...a, ...b]) if (!byId.has(h.id)) byId.set(h.id, h);
  const sorted = [...byId.values()].sort(newer).filter((h) => !cursor || after(h, cursor));
  const page = sorted.slice(0, limit);
  const last = page.at(-1);
  return { ids: page.map((h) => h.id), next: sorted.length > limit && last ? { t: last.first_seen_at, id: last.id } : null };
}
