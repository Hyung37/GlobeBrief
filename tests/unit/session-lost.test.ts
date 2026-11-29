import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 코드 검토(2026-11-29): 서버가 세션을 끝냈는데(오래 안 씀 등) 화면은 알지 못했다. 알림 확인(1분마다)이 401을 받아도 조용히 넘겨서
// 아바타·회원 메뉴가 그대로 남고, 누르는 것마다 "회원 전용" 오류가 났다(새로 고칠 때까지).
// 이제 어느 요청이든 "로그인이 필요합니다"(UNAUTHENTICATED)를 받으면 계정 상태를 다시 확인해 로그인 전 화면으로 바꾼다.

type Route = (url: string, init?: RequestInit) => { status: number; body: unknown };
function stubFetch(route: Route) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(url);
      const r = route(url, init);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}
const user = { user: { username: "tester1" }, watchlist: { countries: ["KR"], stocks: [] } };
const err = (code: string, status: number) => ({ status, body: { error: { code, message: code, retryable: false } } });
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_DATA_MODE", "live");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the screen notices when the server ended the session", () => {
  it("a 401 UNAUTHENTICATED from any request (e.g. the notification poll) switches the account to logged out", async () => {
    let sessionAlive = true;
    stubFetch((url) => {
      if (url === "/api/auth/login") return { status: 200, body: { data: user, meta: {} } };
      if (url === "/api/auth/me") return { status: 200, body: { data: sessionAlive ? user : { user: null, watchlist: null }, meta: {} } };
      return err("UNAUTHENTICATED", 401);
    });
    const account = await import("@/lib/client/account");
    const { apiFetch } = await import("@/lib/client/api");
    await account.login("tester1", "right123a");
    expect(account.accountSnapshot().status).toBe("user");
    sessionAlive = false; // 서버가 오래 안 써서 로그아웃시킴
    await expect(apiFetch("/api/me/notifications?limit=50")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await flush();
    await flush();
    expect(account.accountSnapshot().status).toBe("guest");
    expect(account.accountSnapshot().countries).toEqual([]);
  });

  it("a wrong password (401 INVALID_CREDENTIALS) does not touch the account state", async () => {
    const calls = stubFetch((url) => (url === "/api/auth/login" ? err("INVALID_CREDENTIALS", 401) : { status: 200, body: { data: { user: null, watchlist: null }, meta: {} } }));
    const account = await import("@/lib/client/account");
    await expect(account.login("tester1", "wrong")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await flush();
    expect(calls.filter((u) => u === "/api/auth/me")).toEqual([]);
  });
});
