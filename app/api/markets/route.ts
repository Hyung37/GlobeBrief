import type { NextRequest } from "next/server";
import { badRequest, handler, ok, publicRepo } from "@/lib/api/http";

export const GET = handler(async (req: NextRequest) => {
  const country = req.nextUrl.searchParams.get("country")?.toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(country)) badRequest("country(ISO alpha-2)가 필요합니다.");
  return ok(await (await publicRepo()).listMarkets(country));
});
