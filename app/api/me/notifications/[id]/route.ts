import { z } from "zod";
import { badRequest, handler, jsonBody, notFound, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";

export const PATCH = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const { id } = await ctx.params;
  const body = z.object({ read: z.literal(true) }).strict().safeParse(await jsonBody(req));
  if (!body.success) badRequest("{ read: true }만 허용됩니다.");
  if (!(await repo.markRead(id))) notFound("알림");
  return ok({ id, read: true }, {}, { personal: true });
});
