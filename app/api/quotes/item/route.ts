import type { NextRequest } from "next/server";
import { badRequest, handler, ok } from "@/lib/api/http";
import { requireMember } from "@/lib/auth/server";
import { getQuote, HISTORY_DAYS, parseQuoteId } from "@/lib/quotes/service";

/** 종목 하나: ?id=KOSPI:005930 · US:AAPL, &days=20|60 (최근 거래일 수) */
export const GET = handler(async (req: NextRequest) => {
  await requireMember(); // 회원 전용 (KRX·Alpha Vantage 시세)
  const def = parseQuoteId(req.nextUrl.searchParams.get("id") ?? "");
  if (!def) badRequest("id 형식: KOSPI:005930, KOSDAQ:247540, US:AAPL");
  const days = Number(req.nextUrl.searchParams.get("days") ?? 20);
  if (!(HISTORY_DAYS as readonly number[]).includes(days)) badRequest(`days는 ${HISTORY_DAYS.join(", ")} 중 하나입니다.`);
  return ok(await getQuote(def, days));
});
