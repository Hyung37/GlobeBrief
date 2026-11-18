// 회원가입·로그인 입력 규칙 — 화면(즉시 안내)과 서버(최종 검사)가 같은 규칙을 쓴다.
// 계정은 Supabase Auth에 둔다. Supabase는 이메일이 필요하므로 아이디를 내부용 주소로 바꿔 쓴다(메일은 보내지 않음).
import type { Plan } from "./plan";

export const GENDERS = { male: "남성", female: "여성", unknown: "알 수 없음" } as const;
export type Gender = keyof typeof GENDERS;

export const USERNAME_HINT = "영문 소문자로 시작하는 4~20자 (영문 소문자·숫자·_)";
export const PASSWORD_HINT = "8~64자, 영문과 숫자를 모두 포함";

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

export function checkUsername(v: string): string | null {
  return USERNAME_RE.test(v) ? null : `아이디는 ${USERNAME_HINT}입니다.`;
}

export function checkPassword(pw: string, username = ""): string | null {
  if (pw.length < 8 || pw.length > 64) return "비밀번호는 8~64자입니다.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "비밀번호에 영문과 숫자를 모두 넣어 주세요.";
  if (username && pw.toLowerCase().includes(username.toLowerCase())) return "비밀번호에 아이디를 넣을 수 없습니다.";
  return null;
}

export function checkBirthDate(v: string, today = kstDate()): string | null {
  if (!validDate(v)) return "생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.";
  if (v < "1900-01-01" || v > today) return "생년월일이 올바르지 않습니다.";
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

/** 가입 요청 (화면 → 서버) */
export interface SignupRequest {
  username: string;
  password: string;
  agreeTerms: boolean;
  agreePrivacy: boolean;
  over14: boolean;
  /** 선택 동의: 생년월일·성별 수집·이용. 동의하지 않으면 두 값은 저장하지 않는다 */
  agreeOptional: boolean;
  birthDate?: string;
  gender?: Gender | "";
}

/** 서버 검사를 통과한 가입 정보 */
export interface SignupInput {
  username: string;
  password: string;
  birthDate: string | null;
  gender: Gender | null;
  agreeOptional: boolean;
}

type Invalid = { ok: false; field: string; message: string };

/** 서버용 전체 검사. 통과하면 정리된 값(아이디는 소문자). 생년월일·성별은 선택 동의가 있을 때만 남긴다 */
export function validateSignup(raw: unknown, today = kstDate()): { ok: true; value: SignupInput } | Invalid {
  const o = (raw ?? {}) as Record<string, unknown>;
  const username = String(o.username ?? "").trim().toLowerCase();
  const password = String(o.password ?? "");
  const u = checkUsername(username);
  if (u) return { ok: false, field: "username", message: u };
  const p = checkPassword(password, username);
  if (p) return { ok: false, field: "password", message: p };
  for (const [k, message] of Object.entries(REQUIRED_CONSENTS)) if (o[k] !== true) return { ok: false, field: k, message };

  const agreeOptional = o.agreeOptional === true;
  if (!agreeOptional) return { ok: true, value: { username, password, birthDate: null, gender: null, agreeOptional } };
  const birthDate = String(o.birthDate ?? "").trim() || null;
  const gender = String(o.gender ?? "") || null;
  if (birthDate) {
    const b = checkBirthDate(birthDate, today);
    if (b) return { ok: false, field: "birthDate", message: b };
    if ((ageOn(birthDate, today) ?? 0) < MIN_SIGNUP_AGE) return { ok: false, field: "birthDate", message: REQUIRED_CONSENTS.over14 };
  }
  if (gender && !Object.hasOwn(GENDERS, gender)) return { ok: false, field: "gender", message: "성별을 다시 선택해 주세요." };
  return { ok: true, value: { username, password, birthDate, gender: gender as Gender | null, agreeOptional } };
}

/** 회원 탈퇴: 현재 비밀번호로 한 번 더 확인한다. 누구의 계정인지는 세션에서만 정한다(요청 본문 X) */
export function validateDeleteAccount(raw: unknown): { ok: true; value: { password: string } } | Invalid {
  const password = String(((raw ?? {}) as Record<string, unknown>).password ?? "");
  if (!password) return { ok: false, field: "password", message: "현재 비밀번호를 입력해 주세요." };
  return { ok: true, value: { password } };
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
}
