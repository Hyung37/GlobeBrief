import { badRequest, handler, jsonBody, notFound, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";
import { PatchInterestBody } from "@/lib/contracts/domain";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const { id } = await ctx.params;
  const body = PatchInterestBody.safeParse(await jsonBody(req));
  if (!body.success) badRequest("변경 가능한 설정만 보낼 수 있습니다.");
  const updated = await repo.updateInterest(id, body.data);
  if (!updated) notFound("관심 대상");
  return ok(updated, {}, { personal: true });
});

/** Idempotent: deleting an unknown or foreign id is a no-op (204). */
export const DELETE = handler(async (req: Request, ctx: Ctx) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const { id } = await ctx.params;
  await repo.deleteInterest(id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
});
