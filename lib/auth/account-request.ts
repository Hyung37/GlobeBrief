// 아이디·비밀번호 찾기 요청 (2026-11-29) — 서버(최종 판단)와 화면이 같은 규칙을 쓴다.
// 사용자: 이름·학번·학교 이메일 + 찾는 것(아이디/비밀번호)을 보낸다 → 화면에는 맞든 틀리든 항상 "요청을 받았습니다"만.
//   (일치 여부·아이디를 화면에 보여 주면, 같은 수업 학생의 이름·학번·이메일을 아는 사람이 남의 아이디를 알아낼 수 있다)
// 관리자: /admin에서 요청을 보고 가입 정보와 대조 → 비밀번호 재설정(임시 비밀번호) → 가입한 학교 이메일로 안내 → 완료.
// 요청은 DB 표 account_requests(서버 전용, supabase/migrations/20261129020000_account_requests.sql)에 두고 접수 30일 뒤 지운다.
import { checkFullName, checkSchoolEmail, checkStudentId } from "./rules";
import type { AdminUserRow, MemberStatus, Role } from "./member";

export const ACCOUNT_REQUEST_KINDS = ["username", "password"] as const;
export type AccountRequestKind = (typeof ACCOUNT_REQUEST_KINDS)[number];

/** 요청을 지우는 기준 (접수 후 일수) — 개인정보 처리방침에 같은 값을 적는다 */
export const ACCOUNT_REQUEST_KEEP_DAYS = 30;

export const ACCOUNT_REQUEST_LIMITS = {
  /** 같은 IP: 15분에 3번 */
  perIp: 3,
  ipWindowMs: 15 * 60_000,
  /** 처리를 기다리는 요청 전체 한도 — 넘으면 관리자가 정리할 때까지 받지 않는다 (장난 요청이 끝없이 쌓이지 않게) */
  maxOpen: 100,
} as const;

export interface AccountRequestInput {
  kinds: AccountRequestKind[];
  fullName: string;
  studentId: string;
  schoolEmail: string;
}

type Invalid = { ok: false; field: string; message: string; code?: "NOT_CONFIGURED" };

/** 서버용 검사. 통과하면 정리된 값(앞뒤 공백 제거, 학교 이메일 소문자, 찾는 것은 정해진 순서로 중복 없이) */
export function validateAccountRequest(raw: unknown, opts: { schoolDomains: string[] }): { ok: true; value: AccountRequestInput } | Invalid {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(o.kinds) || !o.kinds.length || !o.kinds.every((k) => (ACCOUNT_REQUEST_KINDS as readonly unknown[]).includes(k)))
    return { ok: false, field: "kinds", message: "아이디 찾기·비밀번호 재설정 중 하나 이상을 골라 주세요." };
  const kinds = ACCOUNT_REQUEST_KINDS.filter((k) => (o.kinds as unknown[]).includes(k));
  const fullName = String(o.fullName ?? "").trim();
  const studentId = String(o.studentId ?? "").trim();
  const schoolEmail = String(o.schoolEmail ?? "").trim().toLowerCase();
  const n = checkFullName(fullName);
  if (n) return { ok: false, field: "fullName", message: n };
  const sid = checkStudentId(studentId);
  if (sid) return { ok: false, field: "studentId", message: sid };
  if (!opts.schoolDomains.length) return { ok: false, field: "schoolEmail", code: "NOT_CONFIGURED", message: "아직 요청을 받지 않습니다 (학교 이메일 설정 전)." };
  const e = checkSchoolEmail(schoolEmail, opts.schoolDomains);
  if (e) return { ok: false, field: "schoolEmail", message: e };
  return { ok: true, value: { kinds, fullName, studentId, schoolEmail } };
}

/** 사람에게는 보이지 않는 칸(website)을 채웠으면 자동 제출(봇)로 본다 — 저장하지 않고 같은 답만 준다 */
export const isBotSubmission = (raw: unknown): boolean => {
  const w = ((raw ?? {}) as Record<string, unknown>).website;
  return typeof w === "string" && w.trim() !== "";
};

/** 이름 비교: 띄어쓰기·영문 대소문자 무시 */
const nameKey = (s: string | null) => (s ?? "").replace(/\s+/g, "").toLowerCase();

type Who = Pick<AccountRequestInput, "fullName" | "studentId" | "schoolEmail">;
type Same = "name" | "student_id" | "email";

function sameFields(u: AdminUserRow, r: Who): Same[] {
  const out: Same[] = [];
  if (u.full_name && nameKey(u.full_name) === nameKey(r.fullName)) out.push("name");
  if (u.student_id && u.student_id === r.studentId) out.push("student_id");
  if (u.school_email && u.school_email.toLowerCase() === r.schoolEmail.toLowerCase()) out.push("email");
  return out;
}

/** 이름·학번·학교 이메일이 모두 같은 계정 (가입 정보가 없는 기존 테스터 계정은 일치하지 않음) */
export function matchAccount(users: AdminUserRow[], r: Who): AdminUserRow | null {
  return users.find((u) => sameFields(u, r).length === 3) ?? null;
}

export interface SimilarAccount {
  user_id: string;
  username: string | null;
  full_name: string | null;
  student_id: string | null;
  school_email: string | null;
  /** 요청과 같은 항목 */
  same: Same[];
}

/** 일치하지 않을 때 관리자가 참고할 계정: 항목 일부가 같은 계정 (오타 확인용, 관리자만 본다) */
export function similarAccounts(users: AdminUserRow[], r: Who): SimilarAccount[] {
  return users
    .map((u) => ({ u, same: sameFields(u, r) }))
    .filter((x) => x.same.length > 0 && x.same.length < 3)
    .sort((a, b) => b.same.length - a.same.length)
    .slice(0, 3)
    .map(({ u, same }) => ({ user_id: u.user_id, username: u.username, full_name: u.full_name, student_id: u.student_id, school_email: u.school_email, same }));
}

export type AccountRequestStatus = "open" | "done" | "rejected";

/** DB 행 (account_requests) */
export interface StoredAccountRequest {
  id: string;
  kinds: AccountRequestKind[];
  full_name: string;
  student_id: string;
  school_email: string;
  status: AccountRequestStatus;
  created_at: string;
  handled_at: string | null;
}

/** 관리자 화면의 요청 한 줄 (/api/admin/account-requests) */
export interface AccountRequestRow extends StoredAccountRequest {
  /** 지금 계정 목록에서 다시 찾은 일치 계정 (요청 뒤 탈퇴·정보 변경 반영) */
  match: { user_id: string; username: string | null; status: MemberStatus; locked: boolean; role: Role } | null;
  similar: SimilarAccount[];
}

export function toRequestRow(r: StoredAccountRequest, users: AdminUserRow[]): AccountRequestRow {
  const who = { fullName: r.full_name, studentId: r.student_id, schoolEmail: r.school_email };
  const m = matchAccount(users, who);
  return {
    ...r,
    match: m && { user_id: m.user_id, username: m.username, status: m.status, locked: m.locked, role: m.role },
    similar: m ? [] : similarAccounts(users, who),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 관리자 처리 { action: "done" | "reject" } + 요청 ID(주소의 UUID) */
export function parseRequestAction(id: string, raw: unknown): { ok: true; id: string; status: "done" | "rejected" } | { ok: false; message: string } {
  if (!UUID.test(id)) return { ok: false, message: "요청 ID가 올바르지 않습니다." };
  const a = ((raw ?? {}) as Record<string, unknown>).action;
  if (a === "done") return { ok: true, id: id.toLowerCase(), status: "done" };
  if (a === "reject") return { ok: true, id: id.toLowerCase(), status: "rejected" };
  return { ok: false, message: "action은 done, reject입니다." };
}

/**
 * 관리자가 사용자에게 보낼 안내 메일 (관리자 컴퓨터의 메일 프로그램으로 여는 mailto 주소 — 우리 서버는 메일을 보내지 않는다).
 * 받는 사람은 **가입 때 등록된** 학교 이메일. 일치하는 계정이 없으면 아이디 없이 "찾지 못했다"만.
 */
export function requestMailto(o: { to: string; username: string | null; tempPassword: string | null; matched: boolean }): string {
  const lines = ["안녕하세요, GlobeBrief 관리자입니다.", ""];
  if (o.matched && o.username) {
    lines.push("요청하신 계정 정보를 알려 드립니다.", "", `- 아이디: ${o.username}`);
    if (o.tempPassword) lines.push(`- 임시 비밀번호: ${o.tempPassword}`, "", "로그인한 뒤 설정 → 비밀번호 변경에서 꼭 새 비밀번호로 바꿔 주세요.");
  } else {
    lines.push(
      "보내 주신 이름·학번·학교 이메일과 일치하는 계정을 찾지 못했습니다.",
      "가입할 때 입력한 정보로 다시 요청하시거나, 이 메일에 회신해 가입 당시 정보를 알려 주세요.",
    );
  }
  lines.push("", "본인이 요청하지 않았다면 이 메일에 회신해 알려 주세요.");
  const q = new URLSearchParams({ subject: "[GlobeBrief] 아이디·비밀번호 찾기 안내", body: lines.join("\n") });
  // URLSearchParams는 공백을 +로 바꾸는데, 메일 프로그램은 mailto의 +를 그대로 보여 준다 → %20
  return `mailto:${encodeURIComponent(o.to).replace("%40", "@")}?${q.toString().replace(/\+/g, "%20")}`;
}
