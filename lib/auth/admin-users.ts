import "server-only";
// 관리자 키(service role)로 로그인 계정 목록 읽기 — 가입 중복 확인·관리자 화면용. 승인 정보는 app_metadata에 있다(lib/auth/member.ts).
import type { User } from "@supabase/supabase-js";
import { ApiError } from "../api/http";
import type { createSupabaseAdminClient } from "../supabase/admin";
import { memberInfoOf, memberStatusOf, parseAdminUsernames, roleOf, type AdminUserRow } from "./member";
import { usernameFromEmail } from "./rules";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

const PER_PAGE = 1000;

/** 모든 로그인 계정 (수업용이라 많아야 수백 명 — 1,000명씩 끝까지 읽는다) */
export async function listAllUsers(admin: AdminClient): Promise<User[]> {
  const out: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) {
      console.error("[admin-users] list", error.message);
      throw new ApiError(502, "AUTH_ERROR", "회원 목록을 불러오지 못했습니다.", true);
    }
    out.push(...data.users);
    if (data.users.length < PER_PAGE) return out;
  }
}

export function toAdminRow(u: User, admins = parseAdminUsernames(process.env.ADMIN_USERNAMES)): AdminUserRow {
  const username = usernameFromEmail(u.email);
  const info = memberInfoOf(u.app_metadata);
  return {
    user_id: u.id,
    username,
    full_name: info.fullName,
    student_id: info.studentId,
    school_email: info.schoolEmail,
    status: memberStatusOf(u),
    role: roleOf(username, admins),
    created_at: u.created_at,
  };
}
