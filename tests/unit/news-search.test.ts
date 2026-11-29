import { describe, expect, it } from "vitest";
import { cleanNewsQuery, likePattern, NEWS_QUERY_MAX, pageSearchHits, type SearchHit } from "@/lib/news-search";

describe("뉴스 검색어 정리", () => {
  it("앞뒤 공백·연속 공백 정리, 비어 있으면 null", () => {
    expect(cleanNewsQuery("  반도체  ")).toBe("반도체");
    expect(cleanNewsQuery("삼성   전자")).toBe("삼성 전자");
    expect(cleanNewsQuery("   ")).toBeNull();
    expect(cleanNewsQuery(null)).toBeNull();
  });
  it("검색 문법을 깨는 글자(쉼표·괄호·따옴표·백슬래시·와일드카드)는 뺀다", () => {
    expect(cleanNewsQuery('AI,(chip)"%_*\\')).toBe("AIchip");
  });
  it(`너무 길면 ${NEWS_QUERY_MAX}자에서 자른다`, () => {
    expect(cleanNewsQuery("가".repeat(80))!.length).toBe(NEWS_QUERY_MAX);
  });
  it("한 글자 단어도 찾을 수 있다 (예: 금)", () => {
    expect(cleanNewsQuery("금")).toBe("금");
  });
  it("포함 검색 패턴", () => {
    expect(likePattern("반도체")).toBe("%반도체%");
  });
});

describe("뉴스 검색 결과 쪽 나누기 (본문·제목 / 번역 제목 두 곳에서 찾은 것을 합친다)", () => {
  const a = { id: "a", first_seen_at: "2026-11-28T10:00:00Z" };
  const b = { id: "b", first_seen_at: "2026-11-28T09:00:00Z" };
  const c = { id: "c", first_seen_at: "2026-11-27T09:00:00Z" };
  const d = { id: "d", first_seen_at: "2026-11-26T09:00:00Z" };
  it("겹친 기사는 한 번만, 최근 수집 순", () => {
    expect(pageSearchHits([c, a], [a, b], null, 10)).toEqual({ ids: ["a", "b", "c"], next: null });
  });
  it("한 쪽보다 많으면 다음 쪽 표시(마지막 기사 기준)", () => {
    const p = pageSearchHits([a, b, c, d], [], null, 2);
    expect(p.ids).toEqual(["a", "b"]);
    expect(p.next).toEqual({ t: b.first_seen_at, id: "b" });
    expect(pageSearchHits([a, b, c, d], [], p.next, 2)).toEqual({ ids: ["c", "d"], next: null });
  });
  it("같은 시각이면 id 역순으로 안정된 순서", () => {
    const x = { id: "x", first_seen_at: "2026-11-28T10:00:00Z" };
    expect(pageSearchHits([a, x], [], null, 10).ids).toEqual(["x", "a"]);
  });
});

// 코드 검토(2026-11-29): 두 곳에서 각각 최근 400개만 받아 메모리에서 쪽을 나눠, 한쪽이 400개를 넘으면 뒤 쪽에서 그쪽 기사가
// 빠졌고 둘 다 다 쓰면 기사가 더 있어도 "더 없음"이 됐다. 이제 쪽 위치를 질의에도 넣고, 400개를 다 채운 쪽이 있으면
// 그쪽의 가장 오래된 후보까지만 보여 주고 나머지는 다음 쪽에서 이어 받는다. 쪽 위치는 (수집 시각, id) 한 쌍.
describe("뉴스 검색: 끝까지 넘기면 모든 기사가 정확히 한 번씩 나온다 (후보 상한이 있어도)", () => {
  const CAP = 4; // 실제는 NEWS_SEARCH_CANDIDATES(400) — 작게 해서 상한에 자주 걸리게
  const t = (d: number, h = 0) => `2026-11-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`;
  // 질의처럼: 쪽 위치(시각, id)보다 오래된 것 중 최신순(시각, id) CAP개
  const fetchLike = (all: SearchHit[], cursor: { t: string; id: string } | null) =>
    [...all]
      .filter((h) => !cursor || h.first_seen_at < cursor.t || (h.first_seen_at === cursor.t && h.id < cursor.id))
      .sort((x, y) => (x.first_seen_at === y.first_seen_at ? (x.id < y.id ? 1 : -1) : x.first_seen_at < y.first_seen_at ? 1 : -1))
      .slice(0, CAP);
  function pageAll(A: SearchHit[], B: SearchHit[], limit: number) {
    const seen: string[] = [];
    let cursor: { t: string; id: string } | null = null;
    for (let guard = 0; guard < 50; guard++) {
      const a = fetchLike(A, cursor), b = fetchLike(B, cursor);
      const page = pageSearchHits(a, b, cursor, limit, { a: a.length >= CAP, b: b.length >= CAP });
      seen.push(...page.ids);
      if (!page.next) return seen;
      cursor = page.next;
    }
    throw new Error("did not finish");
  }
  const expected = (A: SearchHit[], B: SearchHit[]) =>
    [...new Map([...A, ...B].map((h) => [h.id, h])).values()]
      .sort((x, y) => (x.first_seen_at === y.first_seen_at ? (x.id < y.id ? 1 : -1) : x.first_seen_at < y.first_seen_at ? 1 : -1))
      .map((h) => h.id);

  it("원문 쪽에 최근 기사가 몰리고 번역 제목 쪽은 오래된 기사까지 퍼져 있어도 빠지지 않는다", () => {
    const A = Array.from({ length: 10 }, (_, i) => ({ id: `a${String(i).padStart(2, "0")}`, first_seen_at: t(28, 23 - i) }));
    const B = [3, 5, 9, 12, 20].map((d) => ({ id: `b${d}`, first_seen_at: t(d) })).concat([{ id: "a03", first_seen_at: t(28, 20) }]);
    for (const limit of [2, 3, 5]) expect(pageAll(A, B, limit), `limit ${limit}`).toEqual(expected(A, B));
  });

  it("같은 시각이 많아도(상한 경계에 걸쳐도) 빠지거나 겹치지 않는다", () => {
    const A = Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, first_seen_at: t(20) }));
    const B = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, first_seen_at: i < 3 ? t(20) : t(10) }));
    for (const limit of [2, 4, 7]) expect(pageAll(A, B, limit), `limit ${limit}`).toEqual(expected(A, B));
  });

  it("상한에 안 걸리면 예전과 같다 (마지막 쪽 뒤에는 '더 없음')", () => {
    const A = [{ id: "x", first_seen_at: t(2) }];
    const B = [{ id: "y", first_seen_at: t(1) }];
    expect(pageSearchHits(A, B, null, 5, { a: false, b: false })).toEqual({ ids: ["x", "y"], next: null });
  });
});
