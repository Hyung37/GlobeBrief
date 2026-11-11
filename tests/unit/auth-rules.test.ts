import { describe, expect, it } from "vitest";
import { ageOn, checkBirthDate, checkPassword, checkUsername, GENDERS, loginEmail, usernameFromEmail, validateLogin, validateSignup } from "@/lib/auth/rules";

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
  it("normalizes the username to lower case and accepts exactly the four fields", () => {
    const r = validateSignup({ username: " Hong_gd ", password: "pass1234", birthDate: "1999-01-02", gender: "unknown" });
    expect(r).toEqual({ ok: true, value: { username: "hong_gd", password: "pass1234", birthDate: "1999-01-02", gender: "unknown" } });
  });

  it("reports the first bad field", () => {
    expect(validateSignup({ username: "ab", password: "pass1234", birthDate: "1999-01-02", gender: "male" })).toMatchObject({ ok: false, field: "username" });
    expect(validateSignup({ username: "hong", password: "short", birthDate: "1999-01-02", gender: "male" })).toMatchObject({ ok: false, field: "password" });
    expect(validateSignup({ username: "hong", password: "pass1234", birthDate: "1999-13-02", gender: "male" })).toMatchObject({ ok: false, field: "birthDate" });
    expect(validateSignup({ username: "hong", password: "pass1234", birthDate: "1999-01-02", gender: "x" })).toMatchObject({ ok: false, field: "gender" });
    expect(validateSignup(null)).toMatchObject({ ok: false, field: "username" });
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
