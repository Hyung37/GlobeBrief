import type { NextRequest } from "next/server";
import { handler, notFound, ok, publicRepo } from "@/lib/api/http";

export const GET = handler(async (_req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const article = await (await publicRepo()).getArticle(id);
  if (!article) notFound("기사");
  return ok(article);
});
