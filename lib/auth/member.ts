// 회원제 규칙 (2026-11-18) — 서버(최종 판단)와 화면(잠금 표시)이 같은 규칙을 쓴다.
// 가입 → 관리자 승인(Supabase Auth app_metadata.member_status = approved) → 로그인. 관리자는 환경 변수 ADMIN_USERNAMES.
// 승인된 회원만 뉴스·기사·주가·AI 브리핑·비행기·관심 기능을 쓴다.
// 비회원은 첫 화면(로그인·회원가입·둘러보기: 지구본·위성·지진·나라 이름)과 약관·처리방침·출처만.
// 시연 모드(demo)는 로그인이 없는 개발·자동 테스트용이라 잠그지 않는다 — 공개 배포에는 live만 쓴다.

export type MemberStatus = "pending" | "approved";
export type Role = "member" | "admin";
type Mode = "demo" | "live";

/** DB 값 → 상태. approved가 아니면 모두 대기 (모르는 값을 승인으로 보지 않는다) */
export const parseStatus = (v: unknown): MemberStatus => (v === "approved" ? "approved" : "pending");
/** DB 값 → 역할. admin이 아니면 모두 일반 회원 */
export const parseRole = (v: unknown): Role => (v === "admin" ? "admin" : "member");

/**
 * 회원제 시작 시각. 승인 표시(app_metadata.member_status)가 없는 계정은 이보다 먼저 만든 기존 계정(테스터)만 승인으로 본다 —
 * 그 뒤에 Supabase Auth에 직접 만든 계정(우리 가입 화면을 거치지 않음)은 승인 대기. DB 잠금(is_member, SQL)도 같은 값을 쓴다.
 */
export const LEGACY_MEMBER_CUTOFF = "2026-11-19T00:00:00+09:00";
const CUTOFF_MS = Date.parse(LEGACY_MEMBER_CUTOFF);

/**
 * 로그인 계정의 승인 상태. 승인 정보는 Supabase Auth의 app_metadata에 둔다 — 사용자가 못 고치고 서버가 관리자 키로만 바꾸며,
 * 표 구조를 바꾸지 않아 SQL 없이 쓸 수 있다. 가입 신청은 pending으로 만들고, 관리자가 approved로 바꾼다.
 */
export function memberStatusOf(user: { app_metadata?: Record<string, unknown> | null; created_at?: string | null }): MemberStatus {
  const mark = user.app_metadata?.member_status;
  if (mark !== undefined) return parseStatus(mark);
  const created = Date.parse(user.created_at ?? "");
  return Number.isFinite(created) && created < CUTOFF_MS ? "approved" : "pending";
}

/** 관리자 아이디 목록 (서버 환경 변수 ADMIN_USERNAMES, 쉼표로 여러 개) — SQL 없이 운영자가 정한다 */
export function parseAdminUsernames(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const roleOf = (username: string | null, admins: string[]): Role => (username && admins.includes(username) ? "admin" : "member");

/** 가입 때 받은 학교 이메일·이름·학번 (app_metadata.member — 관리자 승인용, 사용자는 못 고침) */
export function memberInfoOf(appMeta: Record<string, unknown> | null | undefined): { schoolEmail: string | null; fullName: string | null; studentId: string | null } {
  const m = (appMeta?.member ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { schoolEmail: str(m.school_email), fullName: str(m.full_name), studentId: str(m.student_id) };
}

type Denied<C extends string> = { ok: false; status: 401 | 403 | 409; code: C; message: string };
export type MemberAccess = { ok: true } | Denied<"UNAUTHENTICATED" | "PENDING_APPROVAL">;
export type AdminAccess = { ok: true } | Denied<"UNAUTHENTICATED" | "FORBIDDEN" | "DEMO_MODE">;

/** 회원 전용 자료를 줄지. 사용자·상태는 서버가 세션에서 얻은 값만 넣는다 (요청 본문 X) */
export function memberAccess(i: { mode: Mode; signedIn: boolean; status: MemberStatus | null }): MemberAccess {
  if (i.mode === "demo") return { ok: true };
  if (!i.signedIn) return { ok: false, status: 401, code: "UNAUTHENTICATED", message: "회원 전용입니다. 로그인해 주세요." };
  if (i.status !== "approved") return { ok: false, status: 403, code: "PENDING_APPROVAL", message: "관리자 승인 대기 중인 계정입니다." };
  return { ok: true };
}

/** 관리자 기능(가입 승인·회원 삭제)을 쓸 수 있는지 */
export function adminAccess(i: { mode: Mode; signedIn: boolean; status: MemberStatus | null; role: Role | null }): AdminAccess {
  if (i.mode === "demo") return { ok: false, status: 409, code: "DEMO_MODE", message: "시연 모드에는 관리자 기능이 없습니다." };
  if (!i.signedIn) return { ok: false, status: 401, code: "UNAUTHENTICATED", message: "로그인이 필요합니다." };
  if (i.status !== "approved" || i.role !== "admin") return { ok: false, status: 403, code: "FORBIDDEN", message: "관리자만 쓸 수 있습니다." };
  return { ok: true };
}

/** 관리자가 이 계정을 지울(거절·탈퇴 처리) 수 있는지. 자기 자신과 다른 관리자는 안 된다 */
export function canAdminRemove(actorId: string, target: { id: string; role: Role }): { ok: true } | { ok: false; message: string } {
  if (target.id === actorId) return { ok: false, message: "자기 계정은 관리자 화면에서 지울 수 없습니다. 설정의 회원 탈퇴를 쓰세요." };
  if (target.role === "admin") return { ok: false, message: "관리자 계정은 지울 수 없습니다. 먼저 ADMIN_USERNAMES에서 빼세요." };
  return { ok: true };
}

/** 관리자 화면의 계정 한 줄 (/api/admin/users) */
export interface AdminUserRow {
  user_id: string;
  username: string | null;
  full_name: string | null;
  student_id: string | null;
  school_email: string | null;
  status: MemberStatus;
  role: Role;
  created_at: string;
}

/** 관리자 요청 { action: "approve" | "remove" } + 대상 ID(주소의 UUID). 그 밖의 값은 거부 */
export function parseAdminAction(id: string, raw: unknown): { ok: true; id: string; action: "approve" | "remove" } | { ok: false; message: string } {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "계정 ID가 올바르지 않습니다." };
  const action = ((raw ?? {}) as Record<string, unknown>).action;
  if (action !== "approve" && action !== "remove") return { ok: false, message: "action은 approve 또는 remove입니다." };
  return { ok: true, id: id.toLowerCase(), action };
}

/** 로그인 없이 열리는 화면 (그 밖의 화면은 비회원에게 로그인 안내만 보인다) */
const PUBLIC_PATHS = ["/", "/login", "/signup", "/privacy", "/terms", "/credits"];
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/auth/");
}
