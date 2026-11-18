import { describe, expect, it } from "vitest";
import { adminAccess, canAdminRemove, isPublicPath, memberAccess, parseAdminAction, parseRole, parseStatus } from "@/lib/auth/member";

// 회원제(2026-11-18): 가입 → 관리자 승인 → 로그인. 승인된 회원만 뉴스·기사·주가·AI 브리핑·비행기를 본다.
// 비회원(로그인 전)은 지구본 둘러보기(위성·지진·나라 이름)와 약관·처리방침·출처만. 시연 모드(demo)는 잠그지 않는다.

describe("parseStatus / parseRole (DB 값 읽기 — 모르는 값은 가장 약한 권한)", () => {
  it("approved만 승인, 나머지는 모두 대기", () => {
    expect(parseStatus("approved")).toBe("approved");
    for (const v of ["pending", "APPROVED", "", null, undefined, 1]) expect(parseStatus(v), String(v)).toBe("pending");
  });
  it("admin만 관리자, 나머지는 모두 일반 회원", () => {
    expect(parseRole("admin")).toBe("admin");
    for (const v of ["member", "Admin", "", null, undefined]) expect(parseRole(v), String(v)).toBe("member");
  });
});

describe("memberAccess (회원 전용 자료: 뉴스·기사·주가·AI 브리핑·비행기·관심)", () => {
  it("승인된 회원만 통과", () => {
    expect(memberAccess({ mode: "live", signedIn: true, status: "approved" })).toEqual({ ok: true });
  });
  it("로그인 안 했으면 401", () => {
    expect(memberAccess({ mode: "live", signedIn: false, status: null })).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });
  it("가입했지만 승인 대기면 403 (세션을 직접 만들어도 막힘)", () => {
    expect(memberAccess({ mode: "live", signedIn: true, status: "pending" })).toMatchObject({ ok: false, status: 403, code: "PENDING_APPROVAL" });
    expect(memberAccess({ mode: "live", signedIn: true, status: null })).toMatchObject({ ok: false, status: 403, code: "PENDING_APPROVAL" });
  });
  it("시연 모드(로그인 없음, 개발·자동 테스트용)는 잠그지 않는다", () => {
    expect(memberAccess({ mode: "demo", signedIn: false, status: null })).toEqual({ ok: true });
  });
});

describe("adminAccess (관리자 화면: 가입 승인·회원 삭제)", () => {
  it("승인된 관리자만", () => {
    expect(adminAccess({ mode: "live", signedIn: true, status: "approved", role: "admin" })).toEqual({ ok: true });
    expect(adminAccess({ mode: "live", signedIn: true, status: "approved", role: "member" })).toMatchObject({ ok: false, status: 403, code: "FORBIDDEN" });
    expect(adminAccess({ mode: "live", signedIn: true, status: "pending", role: "admin" })).toMatchObject({ ok: false, status: 403 });
    expect(adminAccess({ mode: "live", signedIn: false, status: null, role: null })).toMatchObject({ ok: false, status: 401 });
  });
  it("시연 모드에는 관리자 기능이 없다", () => {
    expect(adminAccess({ mode: "demo", signedIn: false, status: null, role: null })).toMatchObject({ ok: false, code: "DEMO_MODE" });
  });
});

describe("canAdminRemove (관리자가 지울 수 있는 계정)", () => {
  it("다른 일반 회원·승인 대기는 지울 수 있다", () => {
    expect(canAdminRemove("me", { id: "u1", role: "member" })).toEqual({ ok: true });
  });
  it("자기 자신과 다른 관리자는 지울 수 없다", () => {
    expect(canAdminRemove("me", { id: "me", role: "admin" })).toMatchObject({ ok: false });
    expect(canAdminRemove("me", { id: "u2", role: "admin" })).toMatchObject({ ok: false });
  });
});

describe("parseAdminAction (관리자 요청: 승인 또는 삭제만)", () => {
  const id = "3f1c2b4a-1d2e-4f50-8a9b-0c1d2e3f4a5b";
  it("UUID + approve/remove만 받는다", () => {
    expect(parseAdminAction(id, { action: "approve" })).toEqual({ ok: true, id, action: "approve" });
    expect(parseAdminAction(id.toUpperCase(), { action: "remove" })).toEqual({ ok: true, id, action: "remove" });
  });
  it("다른 동작(역할 바꾸기 등)·잘못된 ID는 거부", () => {
    for (const a of [{ action: "admin" }, { action: "APPROVE" }, {}, null]) expect(parseAdminAction(id, a).ok).toBe(false);
    for (const bad of ["1", "x".repeat(36), `${id}' or 1=1`]) expect(parseAdminAction(bad, { action: "approve" }).ok).toBe(false);
  });
});

describe("isPublicPath (로그인 없이 열리는 화면)", () => {
  it("첫 화면(로그인·회원가입·둘러보기)·로그인·회원가입·약관·처리방침·출처만", () => {
    for (const p of ["/", "/login", "/signup", "/privacy", "/terms", "/credits", "/auth/callback"]) expect(isPublicPath(p), p).toBe(true);
  });
  it("뉴스·기사·시장·종목·AI 브리핑·관심·피드·알림·설정·관리자는 회원만", () => {
    for (const p of ["/news", "/news/abc", "/market", "/stock/KOSPI", "/briefing", "/interests", "/feed", "/notifications", "/settings", "/admin", "/loginx", "/privacy-x"])
      expect(isPublicPath(p), p).toBe(false);
  });
});
