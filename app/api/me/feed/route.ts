import type { NextRequest } from "next/server";
import { handler, ok, pageLimit, personalRepo } from "@/lib/api/http";

export const GET = handler(async (req: NextRequest) => {
  const repo = await personalRepo();
  const sp = req.nextUrl.searchParams;
  const page = await repo.listFeed({ entity_id: sp.get("entity_id") ?? undefined, cursor: sp.get("cursor"), limit: pageLimit(sp.get("limit")) });
  return ok(page.items, { next_cursor: page.next_cursor }, { personal: true });
});
