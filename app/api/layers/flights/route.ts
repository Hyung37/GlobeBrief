import { handler, ok } from "@/lib/api/http";
import { FLIGHTS_SUBSCRIBERS_ONLY } from "@/lib/auth/plan";
import { requireMember, requireSubscriber } from "@/lib/auth/server";
import { getFlights } from "@/lib/layers/flights-service";

/**
 * 지구본 비행기 레이어: OpenSky 실시간 위치.
 * live에서는 회원 전용(2026-11-18 회원제 — 비회원 401, 승인 대기 403). 구독자 전용 스위치(FLIGHTS_SUBSCRIBERS_ONLY,
 * lib/auth/plan.ts)를 켜면 구독자 회원만(시연 모드 포함 403). 시연 모드는 스위치가 꺼져 있으면 누구나.
 * 응답은 개인 응답(private, no-store)이라 공용 캐시에 남지 않는다.
 */
export const GET = handler(async () => {
  await requireMember();
  if (FLIGHTS_SUBSCRIBERS_ONLY) await requireSubscriber();
  return ok(await getFlights(), {}, { personal: true });
});
