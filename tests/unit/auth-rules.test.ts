import { describe, expect, it } from "vitest";
import {
  ageOn,
  checkBirthDate,
  checkFullName,
  checkPassword,
  checkSchoolEmail,
  checkStudentId,
  checkUsername,
  genderLabel,
  GENDERS,
  loginEmail,
  REQUIRED_CONSENTS,
  requiredConsents,
  signupClosedMessage,
  signupHints,
  usernameFromEmail,
  validateDeleteAccount,
  validateLogin,
  validateSignup,
} from "@/lib/auth/rules";

describe("username / password / birth date rules", () => {
  it("username: lower-case letter first, 4~20 of [a-z0-9_]", () => {
    for (const ok of ["abcd", "user_01", "a234567890123456789z"]) expect(checkUsername(ok), ok).toBeNull();
    for (const bad of ["abc", "1abc", "Abcd", "ab-cd", "a2345678901234567890x", "ab cd", "가나다라"]) expect(checkUsername(bad), bad).not.toBeNull();
  });

  it("password: 8~64 chars with letters and digits, must not contain the username", () => {
    expect(checkPassword("abcd1234")).toBeNull();
    expect(checkPassword("abc123")).not.toBeNull();
    expect(checkPassword("abcdefgh")).not.toBeNull();
    expect(checkPassword("12345678")).not.toBeNull();
    expect(checkPassword("x".repeat(64) + "1")).not.toBeNull();
    expect(checkPassword("hong1234!", "hong")).not.toBeNull();
  });

  it("birth date: real calendar date between 1900-01-01 and today (KST)", () => {
    expect(checkBirthDate("2000-02-29", "2026-11-11")).toBeNull();
    expect(checkBirthDate("2001-02-29", "2026-11-11")).not.toBeNull();
    expect(checkBirthDate("1899-12-31", "2026-11-11")).not.toBeNull();
    expect(checkBirthDate("2026-11-12", "2026-11-11")).not.toBeNull();
    expect(checkBirthDate("20001010", "2026-11-11")).not.toBeNull();
  });

  it("age is computed (만 나이), never stored", () => {
    expect(ageOn("2000-11-11", "2026-11-11")).toBe(26);
    expect(ageOn("2000-11-12", "2026-11-11")).toBe(25);
    expect(ageOn("bad", "2026-11-11")).toBeNull();
  });

  it("gender offers 알 수 없음", () => {
    expect(Object.keys(GENDERS)).toEqual(["male", "female", "unknown"]);
    expect(GENDERS.unknown).toBe("알 수 없음");
    expect(genderLabel("unknown")).toBe("알 수 없음");
    expect(genderLabel("unknown", "en")).toBe("Unspecified");
  });

  it("messages are Korean by default (server routes) and English when asked (sign-up form)", () => {
    expect(checkPassword("abc123")).toBe("비밀번호는 8~64자입니다.");
    expect(checkPassword("abc123", "", "en")).toBe("Password must be 8–64 characters.");
    expect(checkUsername("1abc")).toMatch(/^아이디는/);
    expect(checkUsername("1abc", "en")).toMatch(/^ID must be/);
    expect(checkBirthDate("bad", "2026-11-11", "en")).toMatch(/YYYY-MM-DD/);
    expect(checkSchoolEmail("x@gmail.com", ["school.ac.kr"])).toBe("학교 이메일(@school.ac.kr)만 가입할 수 있습니다.");
    expect(checkSchoolEmail("x@gmail.com", ["school.ac.kr"], "en")).toBe("Only school email addresses (@school.ac.kr) can sign up.");
    expect(checkFullName("홍", "en")).toMatch(/^Name must be/);
    expect(checkStudentId("1", "en")).toBe("Student ID must be 5–12 digits.");
    expect(requiredConsents().over14).toBe(REQUIRED_CONSENTS.over14);
    expect(requiredConsents("en").over14).toMatch(/14 or older/);
    expect(signupHints("en").studentId).toBe("5–12 digits");
    expect(signupClosedMessage()).toBe("아직 가입을 받지 않습니다 (학교 이메일 설정 전).");
  });
});

describe("validateSignup / validateLogin", () => {
  // 회원제: 아이디·비밀번호 + 학교 이메일·이름·학번(관리자 승인용) + 필수 동의 3개 + 선택 동의(생년월일·성별)
  const agreed = { agreeTerms: true, agreePrivacy: true, over14: true };
  const id = { schoolEmail: " Hong@School.ac.kr ", fullName: " 홍길동 ", studentId: " 202612345 " };
  const opts = { today: "2026-11-18", schoolDomains: ["school.ac.kr"] };
  const ok = { username: "hong", password: "pass1234", ...id, ...agreed };
  const idOut = { schoolEmail: "hong@school.ac.kr", fullName: "홍길동", studentId: "202612345" };

  it("normalizes username·school email to lower case and trims name·student id; birth date and gender only with the optional consent", () => {
    const r = validateSignup({ ...ok, username: " Hong_gd ", birthDate: "1999-01-02", gender: "unknown", agreeOptional: true }, opts);
    expect(r).toEqual({ ok: true, value: { username: "hong_gd", password: "pass1234", ...idOut, birthDate: "1999-01-02", gender: "unknown", agreeOptional: true } });
  });

  it("birth date and gender are optional", () => {
    expect(validateSignup(ok, opts)).toEqual({ ok: true, value: { username: "hong", password: "pass1234", ...idOut, birthDate: null, gender: null, agreeOptional: false } });
  });

  it("without the optional consent, birth date and gender are dropped (not stored)", () => {
    const r = validateSignup({ ...ok, birthDate: "1999-01-02", gender: "male", agreeOptional: false }, opts);
    expect(r).toMatchObject({ ok: true, value: { birthDate: null, gender: null, agreeOptional: false } });
  });

  it("school email must be on an allowed school domain (exactly, not a look-alike)", () => {
    for (const e of ["hong@gmail.com", "hong@school.ac.kr.evil.com", "hong@evilschool.ac.kr", "hong@", "@school.ac.kr", "hong school.ac.kr", ""])
      expect(validateSignup({ ...ok, schoolEmail: e }, opts), e).toMatchObject({ ok: false, field: "schoolEmail" });
    expect(validateSignup({ ...ok, schoolEmail: "a.b-c_1@school.ac.kr" }, opts)).toMatchObject({ ok: true });
  });

  it("sign-up is closed until the school domain is configured", () => {
    expect(validateSignup(ok, { ...opts, schoolDomains: [] })).toMatchObject({ ok: false, field: "schoolEmail", code: "SIGNUP_NOT_CONFIGURED" });
  });

  it("name: 2~30 letters (Korean·English, space·.·-); student id: 5~12 digits", () => {
    for (const n of ["홍", "a".repeat(31), "홍길동1", "<b>", ""]) expect(validateSignup({ ...ok, fullName: n }, opts), n).toMatchObject({ ok: false, field: "fullName" });
    for (const n of ["홍길동", "Gil-dong Hong", "J. Kim"]) expect(validateSignup({ ...ok, fullName: n }, opts), n).toMatchObject({ ok: true });
    for (const n of ["1234", "1".repeat(13), "2026-123", "abc12345", ""]) expect(validateSignup({ ...ok, studentId: n }, opts), n).toMatchObject({ ok: false, field: "studentId" });
  });

  it("all three required consents must be exactly true", () => {
    for (const k of ["agreeTerms", "agreePrivacy", "over14"] as const) {
      expect(validateSignup({ ...ok, [k]: false }, opts), k).toMatchObject({ ok: false, field: k });
      expect(validateSignup({ ...ok, [k]: "true" }, opts), k).toMatchObject({ ok: false, field: k });
    }
  });

  it("under 14 (만 나이) cannot sign up when a birth date is given", () => {
    expect(validateSignup({ ...ok, agreeOptional: true, birthDate: "2012-11-19" }, opts)).toMatchObject({ ok: false, field: "birthDate" });
    expect(validateSignup({ ...ok, agreeOptional: true, birthDate: "2012-11-18" }, opts)).toMatchObject({ ok: true });
  });

  it("reports the first bad field", () => {
    const base = { ...ok, agreeOptional: true };
    expect(validateSignup({ ...base, username: "ab" }, opts)).toMatchObject({ ok: false, field: "username" });
    expect(validateSignup({ ...base, password: "short" }, opts)).toMatchObject({ ok: false, field: "password" });
    expect(validateSignup({ ...base, birthDate: "1999-13-02" }, opts)).toMatchObject({ ok: false, field: "birthDate" });
    expect(validateSignup({ ...base, gender: "x" }, opts)).toMatchObject({ ok: false, field: "gender" });
    expect(validateSignup(null, opts)).toMatchObject({ ok: false, field: "username" });
  });

  it("status and role can never come from the sign-up body", () => {
    const r = validateSignup({ ...ok, status: "approved", role: "admin", plan: "subscriber" }, opts);
    expect(r.ok && Object.keys(r.value).sort()).toEqual(["agreeOptional", "birthDate", "fullName", "gender", "password", "schoolEmail", "studentId", "username"]);
  });

  it("account deletion needs the current password (re-confirmation), nothing else from the body", () => {
    expect(validateDeleteAccount({ password: "pass1234" })).toEqual({ ok: true, value: { password: "pass1234" } });
    expect(validateDeleteAccount({ password: "" })).toMatchObject({ ok: false, field: "password" });
    expect(validateDeleteAccount(null)).toMatchObject({ ok: false, field: "password" });
    // 요청 본문의 사용자 ID는 받지 않는다 (세션에서만)
    expect(validateDeleteAccount({ password: "x", userId: "someone-else" })).toEqual({ ok: true, value: { password: "x" } });
  });

  it("login only needs a well-formed username and a password", () => {
    expect(validateLogin({ username: "Hong", password: "x" })).toEqual({ ok: true, value: { username: "hong", password: "x" } });
    expect(validateLogin({ username: "h", password: "x" }).ok).toBe(false);
    expect(validateLogin({ username: "hong", password: "" }).ok).toBe(false);
  });
});

describe("username ↔ internal login email (Supabase Auth needs an email)", () => {
  it("maps both ways and rejects other domains", () => {
    const e = loginEmail("hong_gd");
    expect(e).toMatch(/^hong_gd@[a-z0-9.-]+$/);
    expect(usernameFromEmail(e)).toBe("hong_gd");
    expect(usernameFromEmail("hong_gd@gmail.com")).toBeNull();
    expect(usernameFromEmail(undefined)).toBeNull();
  });
});
