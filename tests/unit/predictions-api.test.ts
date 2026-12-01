import { beforeEach, describe, expect, it, vi } from "vitest";

// 장 전 AI 예측 API (2026-12-01): 회원만(공용 저장소가 세션을 확인), 장 시작 전에 저장된 예측만.

const repo = { listPredictions: vi.fn(async () => []) };
const gate = { error: null as null | { status: number; code: string } };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/http", async (orig) => {
  const real = await orig<typeof import("@/lib/api/http")>();
  return {
    ...real,
    publicRepo: async () => {
      if (gate.error) throw new real.ApiError(gate.error.status, gate.error.code, "막힘");
      return repo;
    },
  };
});

const get = async (qs = "") => {
  const { GET } = await import("@/app/api/predictions/route");
  const { NextRequest } = await import("next/server");
  return GET(new NextRequest(`http://localhost/api/predictions${qs}`));
};

describe("GET /api/predictions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gate.error = null;
  });

  it("회원: 최근 N일(기본 21일) 예측을 개인 응답(저장 안 함)으로", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const since = (repo.listPredictions.mock.calls[0] as unknown as [{ since: string }])[0].since;
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const days = (Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(since)) / 86_400_000;
    expect(days).toBeGreaterThanOrEqual(20);
    expect(days).toBeLessThanOrEqual(22);
  });

  it("비회원 401 · 승인 대기 403 (공용 저장소의 회원 확인을 그대로 따른다)", async () => {
    gate.error = { status: 401, code: "UNAUTHENTICATED" };
    expect((await get()).status).toBe(401);
    gate.error = { status: 403, code: "PENDING_APPROVAL" };
    expect((await get()).status).toBe(403);
    expect(repo.listPredictions).not.toHaveBeenCalled();
  });

  it("days는 1~60만", async () => {
    expect((await get("?days=7")).status).toBe(200);
    for (const bad of ["0", "61", "abc"]) expect((await get(`?days=${bad}`)).status, bad).toBe(400);
  });
});

// ── Supabase 저장소 ──
type Call = { table: string; method: string; args: unknown[] };
function fakeSupabase(data: Record<string, unknown[]>) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "order", "limit", "eq", "gte", "in"])
      chain[m] = (...args: unknown[]) => {
        calls.push({ table, method: m, args });
        return chain;
      };
    chain.then = (resolve: (v: unknown) => void) => resolve({ data: data[table] ?? [], error: null });
    return chain;
  };
  return { sb: { from } as never, calls };
}

describe("Supabase listPredictions", () => {
  const row = {
    id: "p1",
    instrument_id: "inst-kospi",
    market: "KR",
    target_date: "2026-11-28",
    prob_up: "44.00", // numeric는 문자열로 온다
    direction: "down",
    rationale: { ko: "전날 미국 하락", en: "US fell" },
    evidence_article_ids: ["a1", "a-hidden"],
    created_at: "2026-11-27T22:24:00Z",
    market_open_at: "2026-11-28T00:00:00Z",
    score_status: "scored",
    actual_direction: "down",
    hit: true,
  };

  it("장 시작 전에 저장된 것만, 기간 안의 것만 읽고 종목 이름·참고 기사 제목을 붙인다", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const { sb, calls } = fakeSupabase({
      predictions: [row],
      instruments: [{ id: "inst-kospi", name_ko: "코스피", name_en: "KOSPI" }],
      articles: [{ id: "a1", title: "US stocks fall", article_localizations: [{ language: "ko", translated_title: "미국 증시 하락" }] }],
    });
    const out = await supabasePublicRepository(sb).listPredictions({ since: "2026-11-10" });
    expect(calls).toContainEqual({ table: "predictions", method: "eq", args: ["before_open", true] });
    expect(calls).toContainEqual({ table: "predictions", method: "gte", args: ["target_date", "2026-11-10"] });
    expect(out).toEqual([
      {
        id: "p1",
        instrument_id: "inst-kospi",
        instrument_name: { ko: "코스피", en: "KOSPI" },
        market: "KR",
        target_date: "2026-11-28",
        prob_up: 44,
        direction: "down",
        rationale: { ko: "전날 미국 하락", en: "US fell" },
        created_at: "2026-11-27T22:24:00Z",
        market_open_at: "2026-11-28T00:00:00Z",
        score_status: "scored",
        actual_direction: "down",
        hit: true,
        // 회원이 읽을 수 없는(숨긴) 기사는 빠진다
        evidence: [{ id: "a1", title: { ko: "미국 증시 하락", en: "US stocks fall" } }],
      },
    ]);
  });

  it("예측이 없으면 다른 표를 읽지 않는다", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const { sb, calls } = fakeSupabase({});
    expect(await supabasePublicRepository(sb).listPredictions({ since: "2026-11-10" })).toEqual([]);
    expect(calls.every((c) => c.table === "predictions")).toBe(true);
  });
});
