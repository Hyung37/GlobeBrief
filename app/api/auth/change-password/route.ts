import { createClient } from "@supabase/supabase-js";
import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { validateChangePassword } from "@/lib/auth/rules";
import { getServerConfig } from "@/lib/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 설정에서 비밀번호 변경 { currentPassword, newPassword } (2026-11-26).
 * 누구의 계정인지는 세션에서만 정하고(AGENTS 원칙 4), 현재 비밀번호를 한 번 더 확인한다.
 * 관리자가 재설정해 준 임시 비밀번호를 본인이 바꾸는 데도 쓴다. 지금 로그인 상태는 그대로 둔다.
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const sb = await createSupabaseServerClient();
  const acc = await accountOf(sb);
  if (!acc?.email || !acc.username) throw new ApiError(401, "UNAUTHENTICATED", "로그인이 필요합니다.");
  if (acc.status !== "approved") throw new ApiError(403, "PENDING_APPROVAL", "관리자 승인 대기 중인 계정입니다.");
  const v = validateChangePassword(await jsonBody(req), acc.username);
  if (!v.ok) throw new ApiError(400, "INVALID_INPUT", v.message);

  // 현재 비밀번호 확인은 세션 쿠키와 따로 (틀려도 지금 로그인 상태를 건드리지 않게)
  const cfg = getServerConfig();
  const check = createClient(cfg.supabaseUrl!, cfg.supabaseKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const re = await check.auth.signInWithPassword({ email: acc.email, password: v.value.currentPassword });
  if (re.error || re.data.user?.id !== acc.id) throw new ApiError(401, "WRONG_PASSWORD", "현재 비밀번호가 맞지 않습니다.");

  const { error } = await createSupabaseAdminClient().auth.admin.updateUserById(acc.id, { password: v.value.newPassword });
  if (error) {
    console.error("[change-password]", error.message);
    throw new ApiError(502, "AUTH_ERROR", "비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
  return ok({ changed: true }, {}, { personal: true });
});
