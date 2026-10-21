import type { NextRequest } from "next/server";
import { handler, ok, publicRepo } from "@/lib/api/http";

export const GET = handler(async (req: NextRequest) => {
  const repo = await publicRepo();
  return ok(await repo.listCountries(req.nextUrl.searchParams.get("q") ?? undefined));
});
