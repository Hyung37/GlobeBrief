import { describe, expect, it } from "vitest";
import { ageOn, checkBirthDate, checkPassword, checkUsername, GENDERS, loginEmail, usernameFromEmail, validateDeleteAccount, validateLogin, validateSignup } from "@/lib/auth/rules";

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
  });
});

describe("validateSignup / validateLogin", () => {
  // 필수 동의 3개(이용약관·개인정보 수집·만 14세 이상) + 선택 동의(생년월일·성별)
  const agreed = { agreeTerms: true, agreePrivacy: true, over14: true };
  const today = "2026-11-18";

  it("normalizes the username to lower case; birth date and gender are kept only with the optional consent", () => {
    const r = validateSignup({ username: " Hong_gd ", password: "pass1234", birthDate: "1999-01-02", gender: "unknown", ...agreed, agreeOptional: true }, today);
    expect(r).toEqual({ ok: true, value: { username: "hong_gd", password: "pass1234", birthDate: "1999-01-02", gender: "unknown", agreeOptional: true } });
  });

  it("birth date and gender are optional — sign up with id and password only", () => {
    const r = validateSignup({ username: "hong", password: "pass1234", ...agreed }, today);
    expect(r).toEqual({ ok: true, value: { username: "hong", password: "pass1234", birthDate: null, gender: null, agreeOptional: false } });
  });

  it("without the optional consent, birth date and gender are dropped (not stored)", () => {
    const r = validateSignup({ username: "hong", password: "pass1234", birthDate: "1999-01-02", gender: "male", ...agreed, agreeOptional: false }, today);
    expect(r).toMatchObject({ ok: true, value: { birthDate: null, gender: null, agreeOptional: false } });
  });

  it("all three required consents must be exactly true", () => {
    for (const k of ["agreeTerms", "agreePrivacy", "over14"] as const) {
      expect(validateSignup({ username: "hong", password: "pass1234", ...agreed, [k]: false }, today), k).toMatchObject({ ok: false, field: k });
      expect(validateSignup({ username: "hong", password: "pass1234", ...agreed, [k]: "true" }, today), k).toMatchObject({ ok: false, field: k });
    }
  });

  it("under 14 (만 나이) cannot sign up when a birth date is given", () => {
    expect(validateSignup({ username: "hong", password: "pass1234", ...agreed, agreeOptional: true, birthDate: "2012-11-19" }, today)).toMatchObject({ ok: false, field: "birthDate" });
    expect(validateSignup({ username: "hong", password: "pass1234", ...agreed, agreeOptional: true, birthDate: "2012-11-18" }, today)).toMatchObject({ ok: true });
  });

  it("reports the first bad field", () => {
    const base = { ...agreed, agreeOptional: true };
    expect(validateSignup({ username: "ab", password: "pass1234", ...base }, today)).toMatchObject({ ok: false, field: "username" });
    expect(validateSignup({ username: "hong", password: "short", ...base }, today)).toMatchObject({ ok: false, field: "password" });
    expect(validateSignup({ username: "hong", password: "pass1234", birthDate: "1999-13-02", ...base }, today)).toMatchObject({ ok: false, field: "birthDate" });
    expect(validateSignup({ username: "hong", password: "pass1234", gender: "x", ...base }, today)).toMatchObject({ ok: false, field: "gender" });
    expect(validateSignup(null, today)).toMatchObject({ ok: false, field: "username" });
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
