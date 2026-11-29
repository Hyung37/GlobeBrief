import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { toAdminRow } from "@/lib/auth/admin-users";
import { canAdminRemove, canAdminResetPassword, parseAdminAction, withTempPassword } from "@/lib/auth/member";
import { checkPassword, usernameFromEmail } from "@/lib/auth/rules";
import { assertSameOriginJson, requireAdmin } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 관리자: { action: "approve" } 가입 승인 / { action: "remove" } 가입 거절·회원 탈퇴 처리(계정과 개인 기록 즉시 삭제)
 * / { action: "reset_password", password } 비밀번호 재설정 + 로그인 잠금 해제 (사용자가 아이디·비밀번호 찾기로 요청하면 관리자가 임시 비밀번호를 정해
 * 가입한 학교 이메일로 알려 준다). 임시 비밀번호 표시(temp_password)를 켜, 그 회원이 로그인하면 "지금 바꿔 주세요" 배너가 뜬다.
 * 관리자 키로 비밀번호를 바꾸면 그 회원의 기존 로그인(다른 기기 포함)은 모두 끊긴다.
 * 승인 = 로그인 계정 app_metadata.member_status를 approved로 (사용자는 못 고침). 관리자 권한은 세션으로만 확인한다.
 * 자기 자신과 다른 관리자는 지울 수 없다. 관리자 지정은 여기서 하지 않는다(서버 환경 변수 ADMIN_USER_IDS).
 */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await requireAdmin();
  assertSameOriginJson(req);
  const a = parseAdminAction((await ctx.params).id, await jsonBody(req));
  if (!a.ok) throw new ApiError(400, "INVALID_INPUT", a.message);

  const admin = createSupabaseAdminClient();
  const found = await admin.auth.admin.getUserById(a.id);
  if (found.error || !found.data.user) throw new ApiError(404, "NOT_FOUND", "없는 계정입니다.");
  const user = found.data.user;

  if (a.action === "approve") {
    // app_metadata 전체를 보내 다른 값(동의 기록·가입 정보)은 그대로 둔다
    const { error } = await admin.auth.admin.updateUserById(a.id, { app_metadata: { ...user.app_metadata, member_status: "approved" } });
    if (error) {
      console.error("[admin/approve]", error.message);
      throw new ApiError(502, "AUTH_ERROR", "승인하지 못했습니다.", true);
    }
    return ok({ user_id: a.id, status: "approved" }, {}, { personal: true });
  }

  if (a.action === "reset_password") {
    const allowedReset = canAdminResetPassword(actor.id, { id: a.id, role: toAdminRow(user).role });
    if (!allowedReset.ok) throw new ApiError(403, "FORBIDDEN", allowedReset.message);
    const bad = checkPassword(a.password, usernameFromEmail(user.email) ?? "");
    if (bad) throw new ApiError(400, "INVALID_INPUT", bad);
    const { error } = await admin.auth.admin.updateUserById(a.id, { password: a.password, app_metadata: withTempPassword(user.app_metadata) });
    if (error) {
      console.error("[admin/reset-password]", error.message);
      throw new ApiError(502, "AUTH_ERROR", "비밀번호를 바꾸지 못했습니다.", true);
    }
    return ok({ user_id: a.id, reset: true }, {}, { personal: true });
  }

  const allowed = canAdminRemove(actor.id, { id: a.id, role: toAdminRow(user).role });
  if (!allowed.ok) throw new ApiError(403, "FORBIDDEN", allowed.message);
  // 로그인 계정을 지우면 profiles·관심·워치리스트·피드·알림이 함께 지워진다 (on delete cascade)
  const { error } = await admin.auth.admin.deleteUser(a.id);
  if (error) {
    console.error("[admin/remove]", error.message);
    throw new ApiError(502, "DELETE_FAILED", "계정을 지우지 못했습니다.", true);
  }
  return ok({ user_id: a.id, removed: true }, {}, { personal: true });
});
