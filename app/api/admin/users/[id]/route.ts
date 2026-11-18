import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { canAdminRemove, parseAdminAction, parseRole } from "@/lib/auth/member";
import { assertSameOriginJson, requireAdmin } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 관리자: { action: "approve" } 가입 승인 / { action: "remove" } 가입 거절·회원 탈퇴 처리(계정과 개인 기록 즉시 삭제).
 * 관리자 권한은 세션으로만 확인한다. 자기 자신과 다른 관리자는 지울 수 없다. 역할(관리자 지정)은 여기서 바꾸지 않는다(SQL로만).
 */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await requireAdmin();
  assertSameOriginJson(req);
  const a = parseAdminAction((await ctx.params).id, await jsonBody(req));
  if (!a.ok) throw new ApiError(400, "INVALID_INPUT", a.message);

  const admin = createSupabaseAdminClient();
  const target = await admin.from("profiles").select("user_id,role").eq("user_id", a.id).maybeSingle();
  if (target.error) throw new ApiError(502, "DB_ERROR", "계정을 확인하지 못했습니다.", true);
  if (!target.data) throw new ApiError(404, "NOT_FOUND", "없는 계정입니다.");

  if (a.action === "approve") {
    const { error } = await admin.from("profiles").update({ status: "approved" }).eq("user_id", a.id);
    if (error) throw new ApiError(502, "DB_ERROR", "승인하지 못했습니다.", true);
    return ok({ user_id: a.id, status: "approved" }, {}, { personal: true });
  }

  const allowed = canAdminRemove(actor.id, { id: a.id, role: parseRole(target.data.role) });
  if (!allowed.ok) throw new ApiError(403, "FORBIDDEN", allowed.message);
  // auth.users를 지우면 profiles·관심·워치리스트·피드·알림이 함께 지워진다 (on delete cascade)
  const { error } = await admin.auth.admin.deleteUser(a.id);
  if (error) {
    console.error("[admin/remove]", error.message);
    throw new ApiError(502, "DELETE_FAILED", "계정을 지우지 못했습니다.", true);
  }
  return ok({ user_id: a.id, removed: true }, {}, { personal: true });
});
