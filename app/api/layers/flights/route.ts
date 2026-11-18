import { handler, ok } from "@/lib/api/http";
import { FLIGHTS_SUBSCRIBERS_ONLY } from "@/lib/auth/plan";
import { requireSubscriber } from "@/lib/auth/server";
import { getFlights } from "@/lib/layers/flights-service";

/**
 * 지구본 비행기 레이어: OpenSky 실시간 위치.
 * 구독자 전용 스위치(FLIGHTS_SUBSCRIBERS_ONLY, lib/auth/plan.ts)가 켜져 있으면 로그인 안 했을 때 401, 구독자가 아니면(시연 모드 포함) 403.
 * 지금은 임시 해제 — 누구나 받는다. 응답은 개인 응답(private, no-store)으로 보내 스위치를 다시 켜도 공용 캐시에 남지 않게 한다.
 */
export const GET = handler(async () => {
  if (FLIGHTS_SUBSCRIBERS_ONLY) await requireSubscriber();
  return ok(await getFlights(), {}, { personal: true });
});
