import "server-only";
// 관리자 키(service role)로 로그인 계정 목록 읽기 — 가입 중복 확인·관리자 화면용. 승인 정보는 app_metadata에 있다(lib/auth/member.ts).
import type { User } from "@supabase/supabase-js";
import { ApiError } from "../api/http";
import type { createSupabaseAdminClient } from "../supabase/admin";
import { loginLockOf, memberInfoOf, memberStatusOf, parseAdminIds, roleOf, type AdminUserRow } from "./member";
import { loginEmail, usernameFromEmail } from "./rules";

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

/**
 * 아이디로 로그인 계정 찾기 (로그인 잠금 기록·실패 문구용). profiles.username → 계정 ID → 로그인 이메일이 그 아이디와 같은지 확인.
 * 없거나 맞지 않으면 null ("존재하지 않는 아이디"). 조회 자체가 실패하면 예외 — 없는 아이디로 잘못 알리지 않게.
 */
export async function findLoginAccount(admin: AdminClient, username: string): Promise<User | null> {
  const { data, error } = await admin.from("profiles").select("user_id").eq("username", username).maybeSingle();
  if (error) throw new Error(`profiles lookup: ${error.message}`);
  if (!data?.user_id) return null;
  const found = await admin.auth.admin.getUserById(data.user_id as string);
  if (found.error && found.error.status !== 404) throw new Error(`auth lookup: ${found.error.message}`);
  const u = found.data.user;
  return u && u.email?.toLowerCase() === loginEmail(username) ? u : null;
}

export function toAdminRow(u: User, admins = parseAdminIds(process.env.ADMIN_USER_IDS)): AdminUserRow {
  const username = usernameFromEmail(u.email);
  const info = memberInfoOf(u.app_metadata);
  return {
    user_id: u.id,
    username,
    full_name: info.fullName,
    student_id: info.studentId,
    school_email: info.schoolEmail,
    status: memberStatusOf(u),
    role: roleOf(u.id, admins),
    locked: loginLockOf(u.app_metadata).locked,
    created_at: u.created_at,
  };
}
