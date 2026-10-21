import type { NextRequest } from "next/server";
import { handler, ok, pageLimit, personalRepo } from "@/lib/api/http";

export const GET = handler(async (req: NextRequest) => {
  const repo = await personalRepo();
  const sp = req.nextUrl.searchParams;
  const page = await repo.listNotifications({ unread: sp.get("unread") === "true", cursor: sp.get("cursor"), limit: pageLimit(sp.get("limit")) });
  return ok({ items: page.items, unread_count: page.unread_count }, { next_cursor: page.next_cursor }, { personal: true });
});
