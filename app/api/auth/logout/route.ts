import { handler, ok } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearSessionMark } from "@/lib/auth/session-cookie";

export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  await (await createSupabaseServerClient()).auth.signOut();
  await clearSessionMark();
  return ok({ user: null }, {}, { personal: true });
});
