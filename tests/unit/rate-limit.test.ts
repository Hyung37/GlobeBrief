import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter, SIGNUP_LIMITS, signupFlood } from "@/lib/auth/rate-limit";

describe("IP별 횟수 제한 (가입 신청)", () => {
  it("창 안에서 한도까지 허용하고, 넘으면 남은 대기 시간을 알려 준다", () => {
    const lim = createRateLimiter({ limit: 3, windowMs: 60_000 });
    const t0 = 1_000_000;
    expect(lim.hit("1.2.3.4", t0).ok).toBe(true);
    expect(lim.hit("1.2.3.4", t0 + 1000).ok).toBe(true);
    expect(lim.hit("1.2.3.4", t0 + 2000).ok).toBe(true);
    const blocked = lim.hit("1.2.3.4", t0 + 3000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(57); // 첫 요청이 창에서 빠질 때까지
    expect(lim.hit("5.6.7.8", t0 + 3000).ok).toBe(true); // 다른 IP는 따로
  });
  it("창이 지나면 다시 허용 (막힌 시도는 세지 않는다)", () => {
    const lim = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(lim.hit("a", 0).ok).toBe(true);
    expect(lim.hit("a", 30_000).ok).toBe(false);
    expect(lim.hit("a", 60_001).ok).toBe(true);
  });
  it("기억하는 IP 수에 상한이 있다 (메모리가 끝없이 늘지 않게)", () => {
    const lim = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 100 });
    for (let i = 0; i < 500; i++) lim.hit(`ip${i}`, i);
    expect(lim.size()).toBeLessThanOrEqual(100);
  });
});

describe("요청 IP", () => {
  const req = (h: Record<string, string>) => new Request("https://x.test/api", { headers: h });
  it("프록시가 붙인 첫 주소", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(req({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(req({}))).toBe("unknown");
  });
});

describe("전체 가입 신청 한도 (모든 서버 공통 — 로그인 계정 목록 기준)", () => {
  const now = Date.parse("2026-11-26T12:00:00Z");
  const pending = (minutesAgo: number) => ({ app_metadata: { member_status: "pending" }, created_at: new Date(now - minutesAgo * 60_000).toISOString() });
  const approved = { app_metadata: { member_status: "approved" }, created_at: new Date(now - 5 * 60_000).toISOString() };
  it("평소에는 허용", () => {
    expect(signupFlood([pending(5), pending(90), approved], now)).toBeNull();
  });
  it(`최근 1시간 신청이 ${SIGNUP_LIMITS.perHour}건이면 막는다`, () => {
    const users = Array.from({ length: SIGNUP_LIMITS.perHour }, (_, i) => pending(i));
    expect(signupFlood(users, now)).toMatchObject({ retryAfterSec: expect.any(Number) });
    expect(signupFlood(users.slice(1), now)).toBeNull();
  });
  it(`승인 대기가 ${SIGNUP_LIMITS.maxPending}개 쌓이면 관리자가 정리할 때까지 막는다`, () => {
    const users = Array.from({ length: SIGNUP_LIMITS.maxPending }, () => pending(24 * 60));
    expect(signupFlood(users, now)).toMatchObject({ retryAfterSec: 3600 });
  });
});
