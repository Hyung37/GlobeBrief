import { ApiError, handler, ok } from "@/lib/api/http";
import { requireAdmin } from "@/lib/auth/server";
import type { AdminUserRow } from "@/lib/auth/member";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** 관리자: 가입 신청·회원 목록 (승인 대기 먼저). 개인정보라 개인 응답(no-store) */
export const GET = handler(async () => {
  await requireAdmin();
  const { data, error } = await createSupabaseAdminClient()
    .from("profiles")
    .select("user_id,username,full_name,student_id,school_email,status,role,created_at")
    .order("status", { ascending: false }) // pending > approved
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[admin/users]", error.message);
    throw new ApiError(502, "DB_ERROR", "회원 목록을 불러오지 못했습니다.", true);
  }
  return ok(data as AdminUserRow[], {}, { personal: true });
});
