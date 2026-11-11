import { handler, ok } from "@/lib/api/http";
import { getOverview } from "@/lib/quotes/service";

/** 한국·미국 대표 지수와 원/달러 환율 (최근 20거래일 포함) */
export const GET = handler(async () => ok(await getOverview()));
