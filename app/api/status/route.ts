import { handler, ok, publicRepo } from "@/lib/api/http";

export const GET = handler(async () => {
  const status = await (await publicRepo()).getStatus();
  return ok(status, { last_ingested_at: status.last_ingested_at });
});
