import { handler, ok } from "@/lib/api/http";
import { requireMember } from "@/lib/auth/server";
import { getOverview } from "@/lib/quotes/service";

/** 한국·미국 대표 지수와 원/달러 환율 (최근 20거래일 포함) */
export const GET = handler(async () => {
  await requireMember(); // 회원 전용
  return ok(await getOverview());
});
