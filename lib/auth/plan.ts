// 요금제(구독) 규칙 — 서버(최종 판단)와 화면(잠금 표시)이 같은 규칙을 쓴다.
// 요금제는 profiles.plan에 있고, 사용자는 바꿀 수 없다(관리자가 SQL로 지정 — 20261118000000_profile_plan.sql).
// 결제는 이번 범위 밖이다.

export const PLANS = ["free", "subscriber"] as const;
export type Plan = (typeof PLANS)[number];

/** DB 값 → 요금제. subscriber가 아니면 모두 free (모르는 값을 구독자로 보지 않는다) */
export function parsePlan(v: unknown): Plan {
  return v === "subscriber" ? "subscriber" : "free";
}

export type Access = { ok: true } | { ok: false; status: 401 | 403; code: "UNAUTHENTICATED" | "SUBSCRIBERS_ONLY"; message: string };

/** 구독자 전용 자료(비행기 실시간 위치)를 줄지. 사용자·요금제는 서버가 세션에서 얻은 값만 넣는다 */
export function subscriberAccess(input: { mode: "demo" | "live"; signedIn: boolean; plan: Plan | null }): Access {
  if (input.mode === "demo")
    return { ok: false, status: 403, code: "SUBSCRIBERS_ONLY", message: "구독자 전용 기능입니다. 시연 모드에는 로그인·구독이 없습니다." };
  if (!input.signedIn) return { ok: false, status: 401, code: "UNAUTHENTICATED", message: "구독자 전용 기능입니다. 로그인이 필요합니다." };
  if (input.plan !== "subscriber") return { ok: false, status: 403, code: "SUBSCRIBERS_ONLY", message: "구독자 전용 기능입니다." };
  return { ok: true };
}

/** 화면용: 로그인한 구독자인지 (잠금 표시). 최종 판단은 서버 */
export function isSubscriber(user: { plan: Plan } | null | undefined): boolean {
  return user?.plan === "subscriber";
}

/**
 * 비행기 레이어를 구독자 전용으로 할지.
 * **2026-11-18 사용자 요청으로 임시 해제(false)**: 로그인하지 않아도(시연 모드 포함) 누구나 본다.
 * true로 바꾸면 다시 구독자 전용 — 서버(/api/layers/flights)와 화면(잠금 표시)이 모두 이 값을 따른다.
 * 해제해도 OpenSky 호출 수는 그대로다(서버가 정해진 주기로 한 번 받아 모두가 나눠 씀).
 */
export const FLIGHTS_SUBSCRIBERS_ONLY = false;

/**
 * 화면용: 이 사용자에게 비행기 레이어를 열어 줄지 (최종 판단은 서버).
 * live에서는 회원 전용(2026-11-18 회원제 — `user`는 승인된 회원일 때만 있음), 스위치를 켜면 구독자 회원만.
 * 시연 모드(로그인 없음)는 스위치가 꺼져 있으면 누구나.
 */
export function canSeeFlights(user: { plan: Plan } | null | undefined, mode: "demo" | "live", subscribersOnly = FLIGHTS_SUBSCRIBERS_ONLY): boolean {
  if (mode === "demo") return !subscribersOnly;
  return !!user && (!subscribersOnly || isSubscriber(user));
}
