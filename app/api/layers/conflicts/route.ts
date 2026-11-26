import { handler, ok } from "@/lib/api/http";
import { requireMember } from "@/lib/auth/server";
import { getConflicts } from "@/lib/layers/conflicts-service";

/**
 * 지구본 분쟁 지역 레이어: UCDP 기준 전쟁 국가 + 최근 90일 전투 지점 (서버 12시간 캐시).
 * live에서는 회원 전용 — 비회원 둘러보기는 위성·지진만 (2026-11-18 회원제). 개인 응답이라 공용 캐시에 남지 않는다.
 */
export const GET = handler(async () => {
  await requireMember();
  return ok(await getConflicts(), {}, { personal: true });
});
