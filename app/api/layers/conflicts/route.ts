import { handler, ok } from "@/lib/api/http";
import { requireMember } from "@/lib/auth/server";
import { getConflicts } from "@/lib/layers/conflicts-service";

/**
 * 지구본 분쟁 지역 레이어: UCDP 기준 전쟁 국가 + 최근 90일 전투 지점 (서버 12시간 캐시).
 * live에서는 회원 전용 — 비회원 둘러보기는 위성·지진만 (2026-11-18 회원제). 개인 응답이라 공용 캐시에 남지 않는다.
 */
/** UCDP가 느려(쪽마다 20~30초) 처음 받을 때 30초쯤 걸린다 — 배포에서 중간에 끊기지 않게 (12시간 동안은 저장된 것을 쓴다) */
export const maxDuration = 60;

export const GET = handler(async () => {
  await requireMember();
  return ok(await getConflicts(), {}, { personal: true });
});
