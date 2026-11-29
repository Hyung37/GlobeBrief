import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";
import { SESSION_COOKIE, SESSION_NOTICE_COOKIE, writeMark, IDLE_LIMIT_SEC } from "@/lib/auth/session-mark";

// 가짜 Supabase 주소 (외부 호출은 아래 fetch 대역이 받는다)
const AUTH = "sb-example-auth-token";
const SECRET = "test-service-key";
const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  vi.stubEnv("DATA_MODE", "live");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SECRET);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function req(path: string, cookies: Record<string, string>, extra: Record<string, string> = {}, method = "GET") {
  return new NextRequest(`https://globebrief.test${path}`, {
    method,
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), ...extra },
  });
}
/** 응답이 브라우저에 지우라고 한 쿠키 / 새로 쓴 쿠키 */
const cleared = (res: Response, name: string) => res.headers.getSetCookie().some((c) => c.startsWith(`${name}=;`) && /Max-Age=0/i.test(c));
const written = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`) && !/Max-Age=0/i.test(c));
const session = "base64-e30"; // Supabase 세션 쿠키 자리 (내용은 이 검사와 무관)

describe("proxy: 로그인 유지 기간 (오래 안 쓰면 로그아웃)", () => {
  it("로그인 안 한 방문은 아무것도 바꾸지 않는다", async () => {
    const res = await proxy(req("/news", {}));
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("세션은 있는데 사용 표시가 없으면(이 규칙 이전 로그인·브라우저를 닫아 지워짐) 로그아웃 — 안내는 없음", async () => {
    const res = await proxy(req("/news", { [AUTH]: session }));
    expect(cleared(res, AUTH)).toBe(true);
    expect(cleared(res, SESSION_COOKIE)).toBe(true);
    expect(written(res, SESSION_NOTICE_COOKIE)).toBeUndefined();
  });

  it("12시간 넘게 안 썼으면 로그아웃하고 화면에 한 번 알린다", async () => {
    const mark = await writeMark({ remember: false, admin: false, seen: now() - IDLE_LIMIT_SEC.normal - 60 }, SECRET);
    const res = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: mark }));
    expect(cleared(res, AUTH)).toBe(true);
    expect(written(res, SESSION_NOTICE_COOKIE)).toMatch(/=idle/);
  });

  it("서명을 고친 표시는 무효 → 로그아웃", async () => {
    const mark = await writeMark({ remember: true, admin: false, seen: now() }, "someone-else");
    const res = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: mark }));
    expect(cleared(res, AUTH)).toBe(true);
  });

  it("쓰고 있으면 그대로, 몇 분 지났으면 사용 시각만 새로 쓴다 (상태 유지면 30일짜리 쿠키)", async () => {
    const fresh = await writeMark({ remember: true, admin: false, seen: now() - 10 }, SECRET);
    const r1 = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: fresh }));
    expect(r1.headers.getSetCookie()).toEqual([]);

    const old = await writeMark({ remember: true, admin: false, seen: now() - 600 }, SECRET);
    const r2 = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: old }));
    const c = written(r2, SESSION_COOKIE);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(new RegExp(`Max-Age=${IDLE_LIMIT_SEC.remember}`));
    expect(cleared(r2, AUTH)).toBe(false);
  });

  it("상태 유지를 안 고른 표시는 브라우저를 닫으면 사라지는 쿠키로 새로 쓴다", async () => {
    const old = await writeMark({ remember: false, admin: false, seen: now() - 600 }, SECRET);
    const res = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: old }));
    expect(written(res, SESSION_COOKIE)).not.toMatch(/Max-Age|Expires/i);
  });

  // 코드 검토(2026-11-29): 화면이 뒤에서 1분마다 알림을 확인하고 지진·비행기를 새로 받을 때마다 사용 시각이 고쳐져,
  // 공용 PC에 켜 둔 채 떠나도 "오래 안 쓰면 로그아웃"이 끝내 일어나지 않았다. 사람이 한 일(화면 이동·저장 같은 쓰기)만 센다.
  it("화면이 뒤에서 보내는 조회(알림 확인 등)는 사용으로 치지 않는다", async () => {
    const old = await writeMark({ remember: false, admin: false, seen: now() - 600 }, SECRET);
    const bg = { "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
    for (const path of ["/api/me/notifications?limit=50", "/api/layers/earthquakes", "/api/layers/flights"]) {
      const res = await proxy(req(path, { [AUTH]: session, [SESSION_COOKIE]: old }, bg));
      expect(written(res, SESSION_COOKIE), path).toBeUndefined();
    }
    // 화면 미리 받기(prefetch)도 사람이 한 일이 아니다
    const pre = await proxy(req("/news", { [AUTH]: session, [SESSION_COOKIE]: old }, { ...bg, rsc: "1", "next-router-prefetch": "1" }));
    expect(written(pre, SESSION_COOKIE)).toBeUndefined();
  });

  it("화면 이동(주소 열기·화면 안 이동)과 저장 같은 쓰기는 사용으로 친다", async () => {
    const old = await writeMark({ remember: false, admin: false, seen: now() - 600 }, SECRET);
    const cases: [string, Record<string, string>, string][] = [
      ["/news", { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, "GET"],
      ["/feed", { "sec-fetch-mode": "cors", rsc: "1" }, "GET"],
      ["/api/me/notifications/read-all", { "sec-fetch-mode": "cors" }, "POST"],
    ];
    for (const [path, headers, method] of cases) {
      const res = await proxy(req(path, { [AUTH]: session, [SESSION_COOKIE]: old }, headers, method));
      expect(written(res, SESSION_COOKIE), `${method} ${path}`).toBeTruthy();
    }
  });

  it("뒤에서 보내는 조회라도 한도를 넘었으면 로그아웃한다", async () => {
    const stale = await writeMark({ remember: false, admin: false, seen: now() - IDLE_LIMIT_SEC.normal - 60 }, SECRET);
    const res = await proxy(req("/api/me/notifications", { [AUTH]: session, [SESSION_COOKIE]: stale }, { "sec-fetch-mode": "cors" }));
    expect(cleared(res, AUTH)).toBe(true);
  });

  it("시연 모드는 검사하지 않는다", async () => {
    vi.stubEnv("DATA_MODE", "demo");
    const res = await proxy(req("/news", { [AUTH]: session }));
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
