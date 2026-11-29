import { describe, expect, it } from "vitest";
import { canAdminResetPassword, isTempPassword, LOGIN_MAX_FAILURES, loginLockOf, parseAdminAction, withLoginFailure, withLoginReset, withPasswordChanged, withTempPassword, wrongPasswordMessage } from "@/lib/auth/member";
import { validateChangePassword } from "@/lib/auth/rules";

describe(`로그인 잠금: ${LOGIN_MAX_FAILURES}번 틀리면 잠기고, 관리자가 비밀번호를 재설정해야 풀린다`, () => {
  it("기록이 없으면 0번·안 잠김", () => {
    expect(loginLockOf({})).toEqual({ failures: 0, locked: false });
    expect(loginLockOf(null)).toEqual({ failures: 0, locked: false });
  });
  it("틀릴 때마다 1씩 늘고, 3번째에 잠긴다. 다른 app_metadata(승인·가입 정보)는 그대로", () => {
    const base = { member_status: "approved", member: { student_id: "1" } };
    const once = withLoginFailure(base, "2026-11-26T00:00:00Z");
    expect(once).toMatchObject({ member_status: "approved", member: { student_id: "1" }, login_failures: 1 });
    expect(loginLockOf(once)).toEqual({ failures: 1, locked: false });
    const third = withLoginFailure(withLoginFailure(once, "t"), "2026-11-26T00:05:00Z");
    expect(loginLockOf(third)).toEqual({ failures: 3, locked: true });
    expect(third.locked_at).toBe("2026-11-26T00:05:00Z");
  });
  it("성공·재설정하면 기록을 지운다 — Supabase가 병합하므로 null로 보낸다 (다른 값은 그대로)", () => {
    const locked = { member_status: "approved", login_failures: 3, locked_at: "t" };
    const cleared = withLoginReset(locked);
    expect(cleared).toEqual({ member_status: "approved", login_failures: null, locked_at: null });
    expect(loginLockOf(cleared).locked).toBe(false);
  });
  it("숫자가 아닌 값은 0으로 본다 (사용자는 app_metadata를 못 고친다)", () => {
    expect(loginLockOf({ login_failures: "x" })).toEqual({ failures: 0, locked: false });
  });
});

describe("관리자 비밀번호 재설정", () => {
  const id = "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40";
  it("요청 형식: reset_password + 새 비밀번호", () => {
    expect(parseAdminAction(id, { action: "reset_password", password: "temp1234" })).toEqual({ ok: true, id, action: "reset_password", password: "temp1234" });
    expect(parseAdminAction(id, { action: "reset_password" }).ok).toBe(false);
    expect(parseAdminAction(id, { action: "reset_password", password: 1234 }).ok).toBe(false);
  });
  it("자기 계정은 설정 화면에서 바꾼다", () => {
    expect(canAdminResetPassword("me", { id: "me", role: "admin" })).toMatchObject({ ok: false });
    expect(canAdminResetPassword("me", { id: "u1", role: "member" })).toEqual({ ok: true });
  });
  it("다른 관리자 계정은 재설정할 수 없다 (관리자가 다른 관리자 계정을 가져가지 못하게 — 지우기와 같은 규칙)", () => {
    expect(canAdminResetPassword("me", { id: "a2", role: "admin" })).toMatchObject({ ok: false });
  });
});

describe("설정에서 비밀번호 변경 요청", () => {
  it("현재 비밀번호 + 새 비밀번호(규칙 확인, 현재와 달라야)", () => {
    expect(validateChangePassword({ currentPassword: "old1234a", newPassword: "new1234b" }, "tester1")).toEqual({
      ok: true,
      value: { currentPassword: "old1234a", newPassword: "new1234b" },
    });
    expect(validateChangePassword({ currentPassword: "", newPassword: "new1234b" }, "tester1")).toMatchObject({ ok: false, field: "currentPassword" });
    expect(validateChangePassword({ currentPassword: "old1234a", newPassword: "short1" }, "tester1")).toMatchObject({ ok: false, field: "newPassword" });
    expect(validateChangePassword({ currentPassword: "old1234a", newPassword: "tester1abc9" }, "tester1")).toMatchObject({ ok: false, field: "newPassword" });
    expect(validateChangePassword({ currentPassword: "same1234", newPassword: "same1234" }, "tester1")).toMatchObject({ ok: false, field: "newPassword" });
  });
});

describe("임시 비밀번호 표시 (2026-11-29): 관리자가 재설정하면 켜지고, 본인이 바꾸면 꺼진다", () => {
  const stored = { member_status: "approved", login_failures: 3, locked_at: "t" };
  it("관리자 재설정: 잠금 기록을 지우고 임시 비밀번호 표시를 켠다", () => {
    const next = withTempPassword(stored);
    expect(next).toEqual({ member_status: "approved", login_failures: null, locked_at: null, temp_password: true });
    expect(isTempPassword(next)).toBe(true);
  });
  it("본인이 설정에서 바꾸면 지운다 — Supabase 병합 규칙이라 null로 보낸다", () => {
    const next = withPasswordChanged({ ...stored, temp_password: true });
    expect(next).toMatchObject({ temp_password: null, login_failures: null, locked_at: null, member_status: "approved" });
    expect(isTempPassword(next)).toBe(false);
  });
  it("로그인 성공(withLoginReset)은 임시 비밀번호 표시를 건드리지 않는다", () => {
    expect(withLoginReset({ temp_password: true })).not.toHaveProperty("temp_password", null);
  });
  it("true만 임시 비밀번호로 본다", () => {
    expect(isTempPassword({ temp_password: "yes" })).toBe(false);
    expect(isTempPassword(null)).toBe(false);
  });
});

describe("로그인 실패 문구 (2026-11-29 결정: 아이디가 없는지, 비밀번호가 틀렸는지 구분)", () => {
  it("비밀번호가 틀리면 남은 기회를 알려 준다", () => {
    expect(wrongPasswordMessage(2)).toBe(`비밀번호가 틀렸습니다. 2번 더 틀리면 계정이 잠깁니다.`);
    expect(wrongPasswordMessage(1)).toContain("1번 더");
  });
  it("남은 기회를 모르면(기록 실패) 틀렸다는 것만", () => {
    expect(wrongPasswordMessage(null)).toBe("비밀번호가 틀렸습니다.");
  });
});
