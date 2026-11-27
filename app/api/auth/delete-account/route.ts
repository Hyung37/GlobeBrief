import { createClient } from "@supabase/supabase-js";
import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { validateDeleteAccount } from "@/lib/auth/rules";
import { getServerConfig } from "@/lib/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearSessionMark } from "@/lib/auth/session-cookie";

/**
 * 회원 탈퇴 { password }. 누구의 계정인지는 세션에서만 정하고(AGENTS 원칙 4), 현재 비밀번호로 한 번 더 확인한다.
 * auth.users를 지우면 profiles·관심·워치리스트·피드·알림이 함께 지워진다(모든 개인 표가 on delete cascade).
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const v = validateDeleteAccount(await jsonBody(req));
  if (!v.ok) throw new ApiError(400, "INVALID_INPUT", v.message);

  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user?.email) throw new ApiError(401, "UNAUTHENTICATED", "로그인이 필요합니다.");
  const user = data.user;

  // 비밀번호 확인은 세션 쿠키와 따로 (틀려도 지금 로그인 상태를 건드리지 않게)
  const cfg = getServerConfig();
  const check = createClient(cfg.supabaseUrl!, cfg.supabaseKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const re = await check.auth.signInWithPassword({ email: user.email!, password: v.value.password });
  if (re.error || re.data.user?.id !== user.id) throw new ApiError(401, "WRONG_PASSWORD", "비밀번호가 맞지 않습니다.");

  const del = await createSupabaseAdminClient().auth.admin.deleteUser(user.id);
  if (del.error) {
    console.error("[delete-account]", del.error.message);
    throw new ApiError(502, "DELETE_FAILED", "탈퇴 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
  try {
    await sb.auth.signOut({ scope: "local" }); // 세션 쿠키 지우기 (계정은 이미 없음)
  } catch {
    // 쿠키 정리 실패는 무시 — 계정이 없어 다음 요청부터 로그인 전 상태가 된다
  }
  await clearSessionMark();
  return ok({ user: null }, {}, { personal: true });
});
