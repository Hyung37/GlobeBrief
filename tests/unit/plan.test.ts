import { describe, expect, it } from "vitest";
import { FLIGHTS_SUBSCRIBERS_ONLY, canSeeFlights, isSubscriber, parsePlan, subscriberAccess } from "@/lib/auth/plan";

describe("parsePlan (요금제 칸 읽기)", () => {
  it("subscriber만 구독자, 나머지(빈 값·오타·다른 값)는 모두 free", () => {
    expect(parsePlan("subscriber")).toBe("subscriber");
    for (const v of ["free", null, undefined, "", "Subscriber", "admin", 1, {}]) expect(parsePlan(v)).toBe("free");
  });
});

describe("subscriberAccess (구독자 전용 자료 — 비행기)", () => {
  it("로그인한 구독자만 통과", () => {
    expect(subscriberAccess({ mode: "live", signedIn: true, plan: "subscriber" })).toEqual({ ok: true });
  });

  it("로그인 안 했으면 401 UNAUTHENTICATED", () => {
    const r = subscriberAccess({ mode: "live", signedIn: false, plan: null });
    expect(r).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("로그인했지만 일반(free) 요금제면 403 SUBSCRIBERS_ONLY", () => {
    const r = subscriberAccess({ mode: "live", signedIn: true, plan: "free" });
    expect(r).toMatchObject({ ok: false, status: 403, code: "SUBSCRIBERS_ONLY" });
  });

  it("요금제를 못 읽었으면(null) 구독자로 보지 않는다", () => {
    expect(subscriberAccess({ mode: "live", signedIn: true, plan: null })).toMatchObject({ ok: false, status: 403 });
  });

  it("시연 모드는 로그인·구독이 없으므로 항상 403", () => {
    const r = subscriberAccess({ mode: "demo", signedIn: true, plan: "subscriber" });
    expect(r).toMatchObject({ ok: false, status: 403, code: "SUBSCRIBERS_ONLY" });
    if (!r.ok) expect(r.message).toContain("시연");
  });
});

describe("canSeeFlights (비행기 레이어 열기 — 회원 전용 + 구독자 전용 스위치)", () => {
  it("live: 비회원(로그인 전)은 못 본다 — 회원만 (2026-11-18 회원제)", () => {
    expect(canSeeFlights(null, "live", false)).toBe(false);
    expect(canSeeFlights({ plan: "free" }, "live", false)).toBe(true);
  });

  it("live + 구독자 전용 스위치를 켜면 구독자 회원만", () => {
    expect(canSeeFlights({ plan: "subscriber" }, "live", true)).toBe(true);
    expect(canSeeFlights({ plan: "free" }, "live", true)).toBe(false);
    expect(canSeeFlights(null, "live", true)).toBe(false);
  });

  it("시연 모드(로그인 없음)는 스위치가 꺼져 있으면 누구나", () => {
    expect(canSeeFlights(null, "demo", false)).toBe(true);
    expect(canSeeFlights(null, "demo", true)).toBe(false);
  });

  it("구독자 전용 스위치는 지금 꺼짐 (2026-11-18) — 되돌릴 때 이 테스트도 바꾼다", () => {
    expect(FLIGHTS_SUBSCRIBERS_ONLY).toBe(false);
    expect(canSeeFlights({ plan: "free" }, "live")).toBe(true);
  });
});

describe("isSubscriber (화면에서 잠금 표시)", () => {
  it("로그인한 구독자만 true", () => {
    expect(isSubscriber({ plan: "subscriber" })).toBe(true);
    expect(isSubscriber({ plan: "free" })).toBe(false);
    expect(isSubscriber(null)).toBe(false);
  });
});
