import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { parseRequestAction } from "@/lib/auth/account-request";
import { setRequestStatus } from "@/lib/auth/account-requests-store";
import { assertSameOriginJson, requireAdmin } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 관리자: 요청 처리 { action: "done" | "reject" } — 처리 완료(안내 메일을 보냄) / 처리 안 함(정보 불일치 등).
 * 비밀번호 재설정 자체는 /api/admin/users/[id] reset_password. 처리한 관리자는 세션에서만 정한다(요청 본문 X).
 */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const actor = await requireAdmin();
  assertSameOriginJson(req);
  const a = parseRequestAction((await ctx.params).id, await jsonBody(req));
  if (!a.ok) throw new ApiError(400, "INVALID_INPUT", a.message);
  const changed = await setRequestStatus(createSupabaseAdminClient(), a.id, a.status, actor.id);
  if (!changed) throw new ApiError(409, "ALREADY_HANDLED", "이미 처리했거나 없는 요청입니다.");
  return ok({ id: a.id, status: a.status }, {}, { personal: true });
});
