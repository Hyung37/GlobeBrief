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

function req(path: string, cookies: Record<string, string>) {
  return new NextRequest(`https://globebrief.test${path}`, {
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") },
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

  it("시연 모드는 검사하지 않는다", async () => {
    vi.stubEnv("DATA_MODE", "demo");
    const res = await proxy(req("/news", { [AUTH]: session }));
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
