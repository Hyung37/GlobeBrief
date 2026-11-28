import { createClient } from "@supabase/supabase-js";
import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { validateChangePassword } from "@/lib/auth/rules";
import { getServerConfig } from "@/lib/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withLoginReset } from "@/lib/auth/member";

/**
 * 설정에서 비밀번호 변경 { currentPassword, newPassword } (2026-11-26).
 * 누구의 계정인지는 세션에서만 정하고(AGENTS 원칙 4), 현재 비밀번호를 한 번 더 확인한다.
 * 관리자가 재설정해 준 임시 비밀번호를 본인이 바꾸는 데도 쓴다. 이 기기 로그인은 그대로 두고,
 * 다른 기기의 로그인은 끊는다(비밀번호가 새어 바꾸는 경우를 위해). 틀린 횟수·잠금 기록도 지운다.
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
  await check.auth.signOut({ scope: "local" }).catch(() => {}); // 확인용으로 만든 세션은 바로 끊는다

  const admin = createSupabaseAdminClient();
  const current = (await admin.auth.admin.getUserById(acc.id)).data.user?.app_metadata ?? {};
  const { error } = await admin.auth.admin.updateUserById(acc.id, { password: v.value.newPassword, app_metadata: withLoginReset(current) });
  if (error) {
    console.error("[change-password]", error.message);
    throw new ApiError(502, "AUTH_ERROR", "비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
  // 관리자 키로 비밀번호를 바꾸면 Supabase가 이 기기를 포함한 모든 로그인을 끊는다(2026-11-29 확인) →
  // 이 기기만 새 비밀번호로 다시 로그인한다. 다른 기기는 끊긴 채로 둔다. 로그인 유지 표시(쿠키)는 세션과 무관해 그대로 쓴다.
  const again = await sb.auth.signInWithPassword({ email: acc.email, password: v.value.newPassword });
  if (again.error) console.error("[change-password] sign in again", again.error.message);
  const others = await sb.auth.signOut({ scope: "others" }); // 혹시 남은 다른 기기 세션도 끊는다
  if (others.error) console.error("[change-password] sign out others", others.error.message);
  return ok({ changed: true }, {}, { personal: true });
});
