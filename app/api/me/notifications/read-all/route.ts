import { handler, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";

export const POST = handler(async (req: Request) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  return ok({ updated: await repo.markAllRead() }, {}, { personal: true });
});
