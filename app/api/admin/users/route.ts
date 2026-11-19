import { handler, ok } from "@/lib/api/http";
import { listAllUsers, toAdminRow } from "@/lib/auth/admin-users";
import { requireAdmin } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** 관리자: 가입 신청·회원 목록 (승인 대기 먼저, 오래된 순). 개인정보라 개인 응답(no-store) */
export const GET = handler(async () => {
  await requireAdmin();
  const rows = (await listAllUsers(createSupabaseAdminClient())).map((u) => toAdminRow(u));
  rows.sort((a, b) => (a.status === b.status ? a.created_at.localeCompare(b.created_at) : a.status === "pending" ? -1 : 1));
  return ok(rows, {}, { personal: true });
});
