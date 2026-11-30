import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYSIS_FILTERS, isAnalysisFilter } from "@/lib/contracts/domain";

// 뉴스 AI 분석 상태 거르기 (2026-11-30): 전체 / 분석 완료(ready) / 분석 대기(pending).
// 실패(failed)·중지(disabled)는 "전체"에서만 보인다.

describe("분석 상태 필터 값", () => {
  it("분석 완료·분석 대기 두 가지만", () => {
    expect([...ANALYSIS_FILTERS]).toEqual(["ready", "pending"]);
    expect(isAnalysisFilter("ready")).toBe(true);
    expect(isAnalysisFilter("pending")).toBe(true);
    for (const v of ["failed", "disabled", "", "READY", null, undefined]) expect(isAnalysisFilter(v), String(v)).toBe(false);
  });
});

// ── /api/news: analysis 값을 확인해 저장소에 넘긴다 ──
const repo = { listNews: vi.fn(async () => ({ items: [], next_cursor: null })), getStatus: vi.fn(async () => ({ last_ingested_at: null })) };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/http", async (orig) => ({ ...(await orig<object>()), publicRepo: async () => repo }));

describe("GET /api/news?analysis=", () => {
  beforeEach(() => vi.clearAllMocks());
  const get = async (qs: string) => {
    const { GET } = await import("@/app/api/news/route");
    const { NextRequest } = await import("next/server");
    return GET(new NextRequest(`http://localhost/api/news?${qs}`));
  };

  it("분석 완료·대기를 저장소에 넘긴다", async () => {
    expect((await get("analysis=ready&category=society")).status).toBe(200);
    expect(repo.listNews).toHaveBeenCalledWith(expect.objectContaining({ analysis: "ready", category: "society" }));
    await get("analysis=pending");
    expect(repo.listNews).toHaveBeenLastCalledWith(expect.objectContaining({ analysis: "pending" }));
  });

  it("없으면 전체 (거르지 않음)", async () => {
    await get("limit=20");
    expect(repo.listNews).toHaveBeenCalledWith(expect.objectContaining({ analysis: undefined }));
  });

  it("모르는 값은 400", async () => {
    const res = await get("analysis=failed");
    expect(res.status).toBe(400);
    expect(repo.listNews).not.toHaveBeenCalled();
  });
});

// ── Supabase 저장소: 목록·검색 모두 analysis_status로 거른다 ──
type Call = { table: string; method: string; args: unknown[] };
function fakeSupabase() {
  const calls: Call[] = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "eq", "neq", "or", "in", "ilike", "maybeSingle"])
      chain[m] = (...args: unknown[]) => {
        calls.push({ table, method: m, args });
        return chain;
      };
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
    return chain;
  };
  return { sb: { from } as never, calls };
}

describe("Supabase 뉴스 목록·검색의 분석 상태 거르기", () => {
  it("목록: articles.analysis_status = 고른 값", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const { sb, calls } = fakeSupabase();
    await supabasePublicRepository(sb).listNews({ analysis: "pending", limit: 20 });
    expect(calls).toContainEqual({ table: "articles", method: "eq", args: ["analysis_status", "pending"] });
  });

  it("검색: 원문(제목·본문) 쪽과 번역 제목 쪽 둘 다 거른다", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const { sb, calls } = fakeSupabase();
    await supabasePublicRepository(sb).listNews({ q: "반도체", analysis: "ready", limit: 20 });
    expect(calls).toContainEqual({ table: "articles", method: "eq", args: ["analysis_status", "ready"] });
    expect(calls).toContainEqual({ table: "article_localizations", method: "eq", args: ["article.analysis_status", "ready"] });
  });

  it("고르지 않으면 분석 상태로 거르지 않는다", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const { sb, calls } = fakeSupabase();
    await supabasePublicRepository(sb).listNews({ limit: 20 });
    expect(calls.some((c) => c.method === "eq" && String(c.args[0]).includes("analysis_status"))).toBe(false);
  });
});
