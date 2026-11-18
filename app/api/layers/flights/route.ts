import { handler, ok } from "@/lib/api/http";
import { requireSubscriber } from "@/lib/auth/server";
import { getFlights } from "@/lib/layers/flights-service";

/**
 * 지구본 비행기 레이어 (구독자 전용): OpenSky 실시간 위치. 로그인 안 했으면 401, 구독자가 아니면(시연 모드 포함) 403.
 * 구독자에게만 주는 자료이므로 공용 캐시에 남지 않게 개인 응답(private, no-store)으로 보낸다.
 */
export const GET = handler(async () => {
  await requireSubscriber();
  return ok(await getFlights(), {}, { personal: true });
});
