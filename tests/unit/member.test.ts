import { describe, expect, it } from "vitest";
import {
  LEGACY_MEMBER_CUTOFF,
  adminAccess,
  canAdminRemove,
  isPublicPath,
  memberAccess,
  memberInfoOf,
  memberStatusOf,
  matchesMemberSearch,
  parseAdminAction,
  parseAdminIds,
  parseRole,
  parseStatus,
  roleOf,
} from "@/lib/auth/member";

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

describe("memberStatusOf (승인 상태는 로그인 계정의 app_metadata — 사용자가 못 고치고 서버 관리자 키로만 바뀜)", () => {
  const before = "2026-11-12T03:00:00Z"; // 회원제 전 테스터 계정
  const after = "2026-11-20T03:00:00Z";
  it("가입 신청(서버가 pending 표시)은 승인 대기, 관리자가 approved로 바꾸면 승인", () => {
    expect(memberStatusOf({ app_metadata: { member_status: "pending" }, created_at: after })).toBe("pending");
    expect(memberStatusOf({ app_metadata: { member_status: "approved" }, created_at: after })).toBe("approved");
  });
  it("표시가 없는 계정: 회원제 전에 만든 기존 계정만 승인, 그 뒤에 (Supabase에 직접) 만든 계정은 대기", () => {
    expect(memberStatusOf({ app_metadata: {}, created_at: before })).toBe("approved");
    expect(memberStatusOf({ app_metadata: { provider: "email" }, created_at: after })).toBe("pending");
    expect(memberStatusOf({ app_metadata: undefined, created_at: undefined })).toBe("pending");
  });
  it("기존 계정이라도 pending 표시가 있으면 대기, 모르는 값은 대기", () => {
    expect(memberStatusOf({ app_metadata: { member_status: "pending" }, created_at: before })).toBe("pending");
    expect(memberStatusOf({ app_metadata: { member_status: "APPROVED" }, created_at: before })).toBe("pending");
  });
  it("기준 시각은 회원제 시작(2026-11-19 00:00 KST)", () => {
    expect(LEGACY_MEMBER_CUTOFF).toBe("2026-11-19T00:00:00+09:00");
    expect(memberStatusOf({ app_metadata: {}, created_at: "2026-11-18T14:59:59Z" })).toBe("approved");
    expect(memberStatusOf({ app_metadata: {}, created_at: "2026-11-18T15:00:00Z" })).toBe("pending");
  });
});

describe("관리자 = 환경 변수 ADMIN_USER_IDS에 적힌 계정 고유 ID (서버 전용, SQL 불필요)", () => {
  const A = "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40";
  const B = "7e2d1a9c-5b3f-4e6d-8c1a-9f0b2c4d6e81";
  it("쉼표로 여러 개, 공백·대소문자 정리, ID 형식이 아닌 값(아이디 등)은 무시", () => {
    expect(parseAdminIds(` ${A.toUpperCase()}, ${B} ,, tester1 `)).toEqual([A, B]);
    expect(parseAdminIds(undefined)).toEqual([]);
  });
  it("목록에 있는 계정 ID만 관리자", () => {
    expect(roleOf(A, [A])).toBe("admin");
    expect(roleOf(B, [A])).toBe("member");
    expect(roleOf(null, [A])).toBe("member");
  });
  it("로그인 이메일(아이디)로는 관리자가 되지 않는다 — 사용자가 자기 이메일을 바꿔도 관리자가 될 수 없게", () => {
    expect(roleOf("tester1", parseAdminIds("tester1"))).toBe("member");
  });
});

describe("memberInfoOf (가입 때 받은 학교 이메일·이름·학번 — app_metadata.member)", () => {
  it("문자열만 꺼내고 없으면 null", () => {
    expect(memberInfoOf({ member: { school_email: "a@school.ac.kr", full_name: "홍길동", student_id: "20261234" } })).toEqual({
      schoolEmail: "a@school.ac.kr",
      fullName: "홍길동",
      studentId: "20261234",
    });
    expect(memberInfoOf({ member: { full_name: 3 } })).toEqual({ schoolEmail: null, fullName: null, studentId: null });
    expect(memberInfoOf(undefined)).toEqual({ schoolEmail: null, fullName: null, studentId: null });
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
  it("첫 화면(로그인·회원가입·둘러보기)·로그인·회원가입·아이디·비밀번호 찾기·약관·처리방침·출처만", () => {
    for (const p of ["/", "/login", "/signup", "/account-help", "/privacy", "/terms", "/credits", "/auth/callback"]) expect(isPublicPath(p), p).toBe(true);
  });
  it("뉴스·기사·시장·종목·AI 브리핑·관심·피드·알림·설정·관리자는 회원만", () => {
    for (const p of ["/news", "/news/abc", "/market", "/stock/KOSPI", "/briefing", "/interests", "/feed", "/notifications", "/settings", "/admin", "/loginx", "/privacy-x"])
      expect(isPublicPath(p), p).toBe(false);
  });
});

describe("관리자 회원 검색 (2026-12-01: 관리자에게 연락한 사람을 회원 목록에서 빨리 찾기)", () => {
  const row = { username: "hong12", full_name: "홍길동", student_id: "202612345", school_email: "Hong@kangnam.ac.kr" };
  it("이름·학번·학교 이메일·아이디 중 하나에 들어 있으면 찾는다", () => {
    for (const q of ["홍길동", "길동", "2026123", "hong@kangnam", "hong12"]) expect(matchesMemberSearch(row, q), q).toBe(true);
  });
  it("띄어쓰기·대소문자는 무시, 빈 검색어는 모두", () => {
    expect(matchesMemberSearch(row, "홍 길동")).toBe(true);
    expect(matchesMemberSearch(row, "HONG@KANGNAM")).toBe(true);
    expect(matchesMemberSearch(row, "  ")).toBe(true);
  });
  it("없으면 false, 가입 정보가 없는 계정도 오류 없이", () => {
    expect(matchesMemberSearch(row, "김철수")).toBe(false);
    expect(matchesMemberSearch({ username: null, full_name: null, student_id: null, school_email: null }, "홍")).toBe(false);
  });
});
