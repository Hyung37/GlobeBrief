import { describe, expect, it } from "vitest";
import { cleanNewsQuery, likePattern, NEWS_QUERY_MAX, pageSearchHits } from "@/lib/news-search";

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
