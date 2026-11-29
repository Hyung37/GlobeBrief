import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// 뉴스 검색은 두 곳(기사 원문 제목·본문 / AI 번역 제목)에서 각각 최대 400개 후보를 받아 합친다.
// 번역 제목 쪽에 정렬이 없어 아무 400개가 왔다 — 실제 DB에서 정렬 없이 받으면 가장 오래된 11/11 기사부터 왔다(11/29 확인).
// 흔한 단어는 최신 기사가 빠지고 결과가 매번 달라질 수 있으므로, 두 쪽 모두 기사 수집 시각 최신순으로 받아야 한다.

type Call = { table: string; ops: [string, unknown[]][] };
function fakeSupabase() {
  const calls: Call[] = [];
  const builder = (call: Call): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
          return (...args: unknown[]) => {
            call.ops.push([prop, args]);
            return builder(call);
          };
        },
      },
    );
  return {
    calls,
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      return builder(call);
    },
  };
}

describe("news search candidates are the newest matches on both sides", () => {
  it("orders the translated-title candidates by the article's first_seen_at, newest first", async () => {
    const { supabasePublicRepository } = await import("@/lib/repositories/supabase");
    const sb = fakeSupabase();
    await supabasePublicRepository(sb as never).listNews({ q: "반도체", limit: 20 });
    const titles = sb.calls.find((c) => c.table === "article_localizations");
    const articles = sb.calls.find((c) => c.table === "articles");
    expect(titles, "translated-title query").toBeTruthy();
    const orderOf = (c: Call | undefined) => c?.ops.filter(([op]) => op === "order").map(([, a]) => a);
    expect(orderOf(articles)).toContainEqual(["first_seen_at", { ascending: false }]);
    expect(orderOf(titles)).toContainEqual(["article(first_seen_at)", { ascending: false }]);
  });
});
