// 회원가입·로그인 입력 규칙 — 화면(즉시 안내)과 서버(최종 검사)가 같은 규칙을 쓴다.
// 계정은 Supabase Auth에 둔다. Supabase는 이메일이 필요하므로 아이디를 내부용 주소로 바꿔 쓴다(메일은 보내지 않음).
// 안내·오류 문장은 기본이 한국어(서버 API 응답은 한국어 그대로). 화면은 `lang`을 넘겨 표시 언어로 받는다.
import type { Lang } from "../contracts/ai";
import { translator } from "../i18n";
import type { Plan } from "./plan";
import type { Role } from "./member";

export const GENDERS = { male: "남성", female: "여성", unknown: "알 수 없음" } as const;
export type Gender = keyof typeof GENDERS;
const GENDERS_EN: Record<Gender, string> = { male: "Male", female: "Female", unknown: "Unspecified" };
/** 성별 표시 이름 (표시 언어) */
export const genderLabel = (g: Gender, lang: Lang = "ko"): string => (lang === "en" ? GENDERS_EN[g] : GENDERS[g]);

export const USERNAME_HINT = "영문 소문자로 시작하는 4~20자 (영문 소문자·숫자·_)";
export const PASSWORD_HINT = "8~64자, 영문과 숫자를 모두 포함";
const USERNAME_HINT_EN = "4–20 characters starting with a lowercase letter (a–z, 0–9, _)";
const PASSWORD_HINT_EN = "8–64 characters with both letters and numbers";

const USERNAME_RE = /^[a-z][a-z0-9_]{3,19}$/;

/** 내부 로그인 주소의 도메인. 실제로 메일을 받지 않는 예약 도메인(.invalid, RFC 2606) */
export const LOGIN_EMAIL_DOMAIN = "users.globebrief.invalid";
export const loginEmail = (username: string) => `${username}@${LOGIN_EMAIL_DOMAIN}`;
export function usernameFromEmail(email: string | null | undefined): string | null {
  const m = /^([a-z][a-z0-9_]{3,19})@(.+)$/.exec(email ?? "");
  return m && m[2] === LOGIN_EMAIL_DOMAIN ? m[1] : null;
}

/** 한국 날짜(YYYY-MM-DD) */
export function kstDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** 만 나이 (한국 날짜 기준). 날짜가 잘못되면 null. 저장하지 않고 그때그때 계산한다 */
export function ageOn(birthDate: string, today = kstDate()): number | null {
  if (!validDate(birthDate)) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export function checkUsername(v: string, lang: Lang = "ko"): string | null {
  const t = translator(lang);
  return USERNAME_RE.test(v) ? null : t(`아이디는 ${USERNAME_HINT}입니다.`, "ID must be 4–20 characters, starting with a lowercase letter (a–z, 0–9, _).");
}

export function checkPassword(pw: string, username = "", lang: Lang = "ko"): string | null {
  const t = translator(lang);
  if (pw.length < 8 || pw.length > 64) return t("비밀번호는 8~64자입니다.", "Password must be 8–64 characters.");
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return t("비밀번호에 영문과 숫자를 모두 넣어 주세요.", "Password must include both letters and numbers.");
  if (username && pw.toLowerCase().includes(username.toLowerCase())) return t("비밀번호에 아이디를 넣을 수 없습니다.", "Password can't contain your ID.");
  return null;
}

export function checkBirthDate(v: string, today = kstDate(), lang: Lang = "ko"): string | null {
  const t = translator(lang);
  if (!validDate(v)) return t("생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.", "Enter your date of birth as YYYY-MM-DD.");
  if (v < "1900-01-01" || v > today) return t("생년월일이 올바르지 않습니다.", "Date of birth is not valid.");
  return null;
}

/** 가입할 수 있는 최소 만 나이. 만 14세 미만은 법정대리인 동의가 필요해(개인정보 보호법 제22조의2) 받지 않는다 */
export const MIN_SIGNUP_AGE = 14;

/** 필수 동의 (이용약관 · 개인정보 수집·이용 · 만 14세 이상 확인) */
export const REQUIRED_CONSENTS = {
  agreeTerms: "이용약관에 동의해 주세요.",
  agreePrivacy: "개인정보 수집·이용에 동의해 주세요.",
  over14: `만 ${MIN_SIGNUP_AGE}세 이상만 가입할 수 있습니다.`,
} as const;
const REQUIRED_CONSENTS_EN: Record<keyof typeof REQUIRED_CONSENTS, string> = {
  agreeTerms: "Please agree to the Terms of Service.",
  agreePrivacy: "Please agree to the collection and use of personal information.",
  over14: `You must be ${MIN_SIGNUP_AGE} or older to sign up.`,
};
/** 필수 동의 안내 (표시 언어) */
export const requiredConsents = (lang: Lang = "ko"): Record<keyof typeof REQUIRED_CONSENTS, string> =>
  lang === "en" ? REQUIRED_CONSENTS_EN : REQUIRED_CONSENTS;

/** 학교 이메일 도메인이 설정되지 않아 가입을 받지 않을 때 */
export const signupClosedMessage = (lang: Lang = "ko") =>
  translator(lang)("아직 가입을 받지 않습니다 (학교 이메일 설정 전).", "Sign-up is not open yet (school email not configured).");

/** 학교 이메일로 받을 도메인 목록 (환경 변수 `NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS`, 쉼표로 여러 개). 비어 있으면 가입을 받지 않는다 */
export function parseSchoolDomains(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export const NAME_HINT = "실명 2~30자 (한글·영문)";
export const STUDENT_ID_HINT = "숫자 5~12자리";
const NAME_HINT_EN = "Real name, 2–30 characters (Korean or English letters)";
const STUDENT_ID_HINT_EN = "5–12 digits";

/** 가입 양식의 입력 안내 (표시 언어) */
export function signupHints(lang: Lang = "ko") {
  return lang === "en"
    ? { username: USERNAME_HINT_EN, password: PASSWORD_HINT_EN, fullName: NAME_HINT_EN, studentId: STUDENT_ID_HINT_EN }
    : { username: USERNAME_HINT, password: PASSWORD_HINT, fullName: NAME_HINT, studentId: STUDENT_ID_HINT };
}

/** 학교 이메일: 허용한 도메인과 정확히 같아야 한다 (school.ac.kr.evil.com·evilschool.ac.kr 같은 비슷한 주소는 거부) */
export function checkSchoolEmail(v: string, domains: string[], lang: Lang = "ko"): string | null {
  const t = translator(lang);
  const m = /^([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})$/.exec(v);
  if (!m) return t("학교 이메일 주소를 확인해 주세요.", "Check your school email address.");
  const allowed = domains.map((d) => `@${d}`).join(", ");
  if (!domains.includes(m[2])) return t(`학교 이메일(${allowed})만 가입할 수 있습니다.`, `Only school email addresses (${allowed}) can sign up.`);
  return null;
}

export function checkFullName(v: string, lang: Lang = "ko"): string | null {
  return /^[가-힣A-Za-z][가-힣A-Za-z .-]{0,28}[가-힣A-Za-z.]$/.test(v)
    ? null
    : translator(lang)(`이름은 ${NAME_HINT}입니다.`, "Name must be your real name, 2–30 characters (Korean or English letters).");
}

export function checkStudentId(v: string, lang: Lang = "ko"): string | null {
  return /^\d{5,12}$/.test(v) ? null : translator(lang)(`학번은 ${STUDENT_ID_HINT}입니다.`, "Student ID must be 5–12 digits.");
}

/** 가입 요청 (화면 → 서버) */
export interface SignupRequest {
  username: string;
  password: string;
  /** 관리자가 수업 관계자인지 확인하는 데 쓴다 (승인 전 대기) */
  schoolEmail: string;
  fullName: string;
  studentId: string;
  agreeTerms: boolean;
  agreePrivacy: boolean;
  over14: boolean;
  /** 선택 동의: 생년월일·성별 수집·이용. 동의하지 않으면 두 값은 저장하지 않는다 */
  agreeOptional: boolean;
  birthDate?: string;
  gender?: Gender | "";
}

/** 서버 검사를 통과한 가입 정보. 상태(승인 대기)·역할(일반)은 여기에 없다 — DB 기본값만 쓴다 */
export interface SignupInput {
  username: string;
  password: string;
  schoolEmail: string;
  fullName: string;
  studentId: string;
  birthDate: string | null;
  gender: Gender | null;
  agreeOptional: boolean;
}

type Invalid = { ok: false; field: string; message: string; code?: "SIGNUP_NOT_CONFIGURED" };

/** 서버용 전체 검사. 통과하면 정리된 값(아이디·학교 이메일은 소문자). 생년월일·성별은 선택 동의가 있을 때만 남긴다 */
export function validateSignup(raw: unknown, opts: { today?: string; schoolDomains: string[] }): { ok: true; value: SignupInput } | Invalid {
  const today = opts.today ?? kstDate();
  const o = (raw ?? {}) as Record<string, unknown>;
  const username = String(o.username ?? "").trim().toLowerCase();
  const password = String(o.password ?? "");
  const schoolEmail = String(o.schoolEmail ?? "").trim().toLowerCase();
  const fullName = String(o.fullName ?? "").trim();
  const studentId = String(o.studentId ?? "").trim();
  const u = checkUsername(username);
  if (u) return { ok: false, field: "username", message: u };
  const p = checkPassword(password, username);
  if (p) return { ok: false, field: "password", message: p };
  if (!opts.schoolDomains.length)
    return { ok: false, field: "schoolEmail", code: "SIGNUP_NOT_CONFIGURED", message: signupClosedMessage() };
  const e = checkSchoolEmail(schoolEmail, opts.schoolDomains);
  if (e) return { ok: false, field: "schoolEmail", message: e };
  const n = checkFullName(fullName);
  if (n) return { ok: false, field: "fullName", message: n };
  const sid = checkStudentId(studentId);
  if (sid) return { ok: false, field: "studentId", message: sid };
  for (const [k, message] of Object.entries(REQUIRED_CONSENTS)) if (o[k] !== true) return { ok: false, field: k, message };

  const base = { username, password, schoolEmail, fullName, studentId };
  const agreeOptional = o.agreeOptional === true;
  if (!agreeOptional) return { ok: true, value: { ...base, birthDate: null, gender: null, agreeOptional } };
  const birthDate = String(o.birthDate ?? "").trim() || null;
  const gender = String(o.gender ?? "") || null;
  if (birthDate) {
    const b = checkBirthDate(birthDate, today);
    if (b) return { ok: false, field: "birthDate", message: b };
    if ((ageOn(birthDate, today) ?? 0) < MIN_SIGNUP_AGE) return { ok: false, field: "birthDate", message: REQUIRED_CONSENTS.over14 };
  }
  if (gender && !Object.hasOwn(GENDERS, gender)) return { ok: false, field: "gender", message: "성별을 다시 선택해 주세요." };
  return { ok: true, value: { ...base, birthDate, gender: gender as Gender | null, agreeOptional } };
}

/** 회원 탈퇴: 현재 비밀번호로 한 번 더 확인한다. 누구의 계정인지는 세션에서만 정한다(요청 본문 X) */
export function validateDeleteAccount(raw: unknown): { ok: true; value: { password: string } } | Invalid {
  const password = String(((raw ?? {}) as Record<string, unknown>).password ?? "");
  if (!password) return { ok: false, field: "password", message: "현재 비밀번호를 입력해 주세요." };
  return { ok: true, value: { password } };
}

/** 설정에서 비밀번호 변경 { currentPassword, newPassword }. 새 비밀번호는 가입 규칙과 같고, 현재와 달라야 한다 */
export function validateChangePassword(
  raw: unknown,
  username: string,
  lang: Lang = "ko",
): { ok: true; value: { currentPassword: string; newPassword: string } } | Invalid {
  const t = translator(lang);
  const o = (raw ?? {}) as Record<string, unknown>;
  const currentPassword = typeof o.currentPassword === "string" ? o.currentPassword : "";
  const newPassword = typeof o.newPassword === "string" ? o.newPassword : "";
  if (!currentPassword) return { ok: false, field: "currentPassword", message: t("현재 비밀번호를 입력해 주세요.", "Enter your current password.") };
  const bad = checkPassword(newPassword, username, lang);
  if (bad) return { ok: false, field: "newPassword", message: bad };
  if (newPassword === currentPassword) return { ok: false, field: "newPassword", message: t("새 비밀번호가 현재 비밀번호와 같습니다.", "The new password is the same as the current one.") };
  return { ok: true, value: { currentPassword, newPassword } };
}

export function validateLogin(raw: unknown): { ok: true; value: { username: string; password: string } } | Invalid {
  const o = (raw ?? {}) as Record<string, unknown>;
  const username = String(o.username ?? "").trim().toLowerCase();
  const password = String(o.password ?? "");
  if (!USERNAME_RE.test(username)) return { ok: false, field: "username", message: "아이디를 확인해 주세요." };
  if (!password) return { ok: false, field: "password", message: "비밀번호를 입력해 주세요." };
  return { ok: true, value: { username, password } };
}

/** 화면에 내보내는 사용자 정보 */
export interface PublicUser {
  username: string;
  birthDate: string | null;
  gender: Gender | null;
  /** 생년월일로 계산한 만 나이 */
  age: number | null;
  /** 요금제 (lib/auth/plan.ts). 화면 잠금 표시용 — 구독자 전용 자료는 서버가 다시 확인한다 */
  plan: Plan;
  /** 관리자면 메뉴에 관리자 화면이 보인다 (권한은 서버가 다시 확인) */
  role: Role;
  /** 가입 때 입력한 이름·학번·학교 이메일 (기존 테스터 계정은 없음) — 본인 화면(설정의 내 정보)에만 */
  fullName: string | null;
  studentId: string | null;
  schoolEmail: string | null;
  /** 가입 시각 */
  joinedAt: string | null;
  /** 관리자가 재설정한 임시 비밀번호로 로그인함 → 화면 위 "지금 바꿔 주세요" 배너 (2026-11-29) */
  tempPassword: boolean;
}
