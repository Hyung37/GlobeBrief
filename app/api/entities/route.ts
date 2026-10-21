import type { NextRequest } from "next/server";
import { EntityType } from "@/lib/contracts/ai";
import { badRequest, handler, ok, publicRepo } from "@/lib/api/http";

export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").slice(0, 100);
  const t = sp.get("type");
  const type = t ? EntityType.safeParse(t) : null;
  if (type && !type.success) badRequest("알 수 없는 type입니다.");
  return ok(await (await publicRepo()).searchEntities(q, type?.data));
});
