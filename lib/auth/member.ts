// 회원제 규칙 (2026-11-18) — 서버(최종 판단)와 화면(잠금 표시)이 같은 규칙을 쓴다.
// 가입 → 관리자 승인(Supabase Auth app_metadata.member_status = approved) → 로그인. 관리자는 환경 변수 ADMIN_USER_IDS(계정 고유 ID).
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * 관리자 계정 고유 ID 목록 (서버 환경 변수 ADMIN_USER_IDS, 쉼표로 여러 개) — SQL 없이 운영자가 정한다.
 * 아이디(로그인 이메일)로 정하지 않는다: 사용자가 자기 이메일을 바꿀 수 있어, 관리자 아이디로 바꿔 관리자가 되는 길을 막는다.
 * ID는 `npm run admin:user-id -- <아이디>`로 찾는다 (scripts/find-user-id.ts).
 */
export function parseAdminIds(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => UUID.test(s));
}

/** `userId`: 세션(getUser)에서 얻은 계정 ID만 넣는다 */
export const roleOf = (userId: string | null, adminIds: string[]): Role => (userId && adminIds.includes(userId.toLowerCase()) ? "admin" : "member");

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
  if (target.role === "admin") return { ok: false, message: "관리자 계정은 지울 수 없습니다. 먼저 ADMIN_USER_IDS에서 빼세요." };
  return { ok: true };
}

// ── 로그인 잠금 (2026-11-26 결정): 비밀번호를 3번 틀리면 잠기고, 관리자에게 문의해 비밀번호를 재설정해야 풀린다 ──
// 기록은 로그인 계정 app_metadata(사용자가 못 고침, 모든 서버 공통)에: login_failures(틀린 횟수), locked_at(잠긴 시각)
export const LOGIN_MAX_FAILURES = 3;

export function loginLockOf(appMeta: Record<string, unknown> | null | undefined): { failures: number; locked: boolean } {
  const n = appMeta?.login_failures;
  const failures = typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;
  return { failures, locked: failures >= LOGIN_MAX_FAILURES };
}

/** 한 번 틀렸을 때의 app_metadata. Supabase는 app_metadata를 **병합**하므로(아래 withLoginReset 참고) 바꿀 키만 보내도 되지만,
 *  읽은 값 전체를 함께 보내 의도를 분명히 한다 */
export function withLoginFailure(appMeta: Record<string, unknown> | null | undefined, now: string): Record<string, unknown> {
  const failures = loginLockOf(appMeta).failures + 1;
  return { ...(appMeta ?? {}), login_failures: failures, ...(failures >= LOGIN_MAX_FAILURES && { locked_at: now }) };
}

/**
 * 로그인 성공·관리자 재설정·비밀번호 변경: 틀린 기록을 지운다.
 * Supabase는 updateUserById의 app_metadata를 **병합**한다 — 키를 빼고 보내면 그대로 남고, null을 보내야 지워진다
 * (2026-11-29 테스트 계정으로 확인: 키를 뺀 재설정 뒤에도 login_failures 3이 남아 계속 잠겨 있었다).
 */
export function withLoginReset(appMeta: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...(appMeta ?? {}), login_failures: null, locked_at: null };
}

// ── 임시 비밀번호 (2026-11-29): 관리자가 재설정하면 app_metadata.temp_password = true → 로그인하면 "지금 바꿔 주세요" 배너.
// 본인이 설정에서 바꾸면 지운다. 로그인 성공(withLoginReset)은 건드리지 않는다.
export const isTempPassword = (appMeta: Record<string, unknown> | null | undefined): boolean => appMeta?.temp_password === true;

/** 관리자 재설정: 잠금 기록을 지우고 임시 비밀번호 표시를 켠다 */
export function withTempPassword(appMeta: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...withLoginReset(appMeta), temp_password: true };
}

/** 본인이 비밀번호를 바꿈: 잠금 기록과 임시 비밀번호 표시를 지운다 (병합 규칙이라 null) */
export function withPasswordChanged(appMeta: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return { ...withLoginReset(appMeta), temp_password: null };
}

/**
 * 로그인에서 비밀번호가 틀렸을 때의 문구 (2026-11-29 결정: 아이디가 없으면 "존재하지 않는 아이디", 있으면 "비밀번호가 틀림"으로 구분).
 * `left`: 잠기기까지 남은 기회 (모르면 null)
 */
export function wrongPasswordMessage(left: number | null): string {
  return left == null ? "비밀번호가 틀렸습니다." : `비밀번호가 틀렸습니다. ${left}번 더 틀리면 계정이 잠깁니다.`;
}

/** 관리자가 이 계정의 비밀번호를 재설정할 수 있는지. 자기 계정은 설정 화면에서 바꾼다 */
export function canAdminResetPassword(actorId: string, target: { id: string; role: Role }): { ok: true } | { ok: false; message: string } {
  if (actorId === target.id) return { ok: false, message: "자기 비밀번호는 설정 화면에서 바꾸세요." };
  // 다른 관리자 계정을 넘겨받지 못하게 (지우기와 같은 규칙). 관리자 계정은 잠기지 않는다(로그인 API, 2026-12-03) — 비밀번호를 잊으면 Supabase 대시보드에서 (RUNBOOK)
  if (target.role === "admin") return { ok: false, message: "관리자 계정의 비밀번호는 재설정할 수 없습니다. 본인이 설정에서 바꾸거나 Supabase 대시보드에서 처리하세요." };
  return { ok: true };
}

/**
 * 관리자 회원 검색 (2026-12-01): 관리자에게 연락한 사람을 회원 목록에서 빨리 찾는다.
 * 이름·학번·학교 이메일·아이디 중 하나에 검색어가 들어 있으면 — 띄어쓰기·대소문자 무시, 빈 검색어는 모두.
 */
export function matchesMemberSearch(
  u: Pick<AdminUserRow, "username" | "full_name" | "student_id" | "school_email">,
  q: string,
): boolean {
  const key = (v: string | null) => (v ?? "").replace(/\s+/g, "").toLowerCase();
  const needle = key(q);
  if (!needle) return true;
  return [u.full_name, u.student_id, u.school_email, u.username].some((v) => key(v).includes(needle));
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
  /** 로그인 3번 실패로 잠김 */
  locked: boolean;
  created_at: string;
}

export type AdminAction =
  | { ok: true; id: string; action: "approve" | "remove" }
  | { ok: true; id: string; action: "reset_password"; password: string }
  | { ok: false; message: string };

/**
 * 관리자 요청 { action: "approve" | "remove" | "reset_password", password? } + 대상 ID(주소의 UUID). 그 밖의 값은 거부.
 * 새 비밀번호의 규칙(길이·영문+숫자·아이디 포함 금지)은 대상 아이디를 아는 API에서 확인한다.
 */
export function parseAdminAction(id: string, raw: unknown): AdminAction {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, message: "계정 ID가 올바르지 않습니다." };
  const o = (raw ?? {}) as Record<string, unknown>;
  if (o.action === "reset_password") {
    if (typeof o.password !== "string" || !o.password) return { ok: false, message: "새 비밀번호를 입력해 주세요." };
    return { ok: true, id: id.toLowerCase(), action: "reset_password", password: o.password };
  }
  if (o.action !== "approve" && o.action !== "remove") return { ok: false, message: "action은 approve, remove, reset_password입니다." };
  return { ok: true, id: id.toLowerCase(), action: o.action };
}

/** 로그인 없이 열리는 화면 (그 밖의 화면은 비회원에게 로그인 안내만 보인다) */
const PUBLIC_PATHS = ["/", "/login", "/signup", "/account-help", "/privacy", "/terms", "/credits"];
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname) || pathname.startsWith("/auth/");
}
