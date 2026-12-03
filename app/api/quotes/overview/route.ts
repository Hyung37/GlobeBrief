import { handler, ok } from "@/lib/api/http";
import { requireMemberWithSavedBars } from "@/lib/quotes/saved";
import { getOverview } from "@/lib/quotes/service";

/** 한국·미국 대표 지수와 원/달러 환율 (최근 20거래일 포함). KRX가 응답하지 않으면 코스피·코스닥은 저장된 종가 */
export const GET = handler(async () => {
  const saved = await requireMemberWithSavedBars(); // 회원 전용
  return ok(await getOverview({ saved }));
});
