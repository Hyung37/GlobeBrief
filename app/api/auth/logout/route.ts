import { handler, ok } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearSessionMark } from "@/lib/auth/session-cookie";

export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  // 이 기기만 (기본값 global은 다른 기기 로그인까지 끊는다 — 화면 안내는 '이 기기에서')
  await (await createSupabaseServerClient()).auth.signOut({ scope: "local" });
  await clearSessionMark();
  return ok({ user: null }, {}, { personal: true });
});
