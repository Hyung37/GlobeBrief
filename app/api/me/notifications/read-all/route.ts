import { handler, ok, personalRepo } from "@/lib/api/http";

export const POST = handler(async () => {
  const repo = await personalRepo();
  return ok({ updated: await repo.markAllRead() }, {}, { personal: true });
});
