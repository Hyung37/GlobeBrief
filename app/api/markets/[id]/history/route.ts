import type { NextRequest } from "next/server";
import { badRequest, handler, notFound, ok, publicRepo } from "@/lib/api/http";
import type { HistoryRange } from "@/lib/repositories/types";

export const GET = handler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const range = (req.nextUrl.searchParams.get("range") ?? "3m") as HistoryRange;
  if (!["1m", "3m", "1y"].includes(range)) badRequest("range는 1m, 3m, 1y 중 하나입니다.");
  const out = await (await publicRepo()).getHistory(id, range);
  if (!out) notFound("자산");
  return ok(out);
});
