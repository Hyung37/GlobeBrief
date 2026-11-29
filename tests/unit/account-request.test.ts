import { describe, expect, it } from "vitest";
import {
  ACCOUNT_REQUEST_KEEP_DAYS,
  isBotSubmission,
  matchAccount,
  parseRequestAction,
  requestMailto,
  similarAccounts,
  toRequestRow,
  validateAccountRequest,
  type StoredAccountRequest,
} from "@/lib/auth/account-request";
import type { AdminUserRow } from "@/lib/auth/member";

// 아이디·비밀번호 찾기 요청 (2026-11-29): 사용자가 이름·학번·학교 이메일을 보내면 관리자 화면에 요청이 쌓이고,
// 관리자가 가입 정보와 대조해 가입한 학교 이메일로 아이디·임시 비밀번호를 알려 준다. 결과는 화면에 보이지 않는다.

const domains = ["kangnam.ac.kr"];
const good = { kinds: ["password"], fullName: " 홍길동 ", studentId: " 202612345 ", schoolEmail: " Hong@Kangnam.ac.kr " };

const row = (o: Partial<AdminUserRow>): AdminUserRow => ({
  user_id: "u-" + (o.username ?? "x"),
  username: "hong12",
  full_name: "홍길동",
  student_id: "202612345",
  school_email: "hong@kangnam.ac.kr",
  status: "approved",
  role: "member",
  locked: false,
  created_at: "2026-11-20T00:00:00Z",
  ...o,
});

describe("요청 검사 (이름·학번·학교 이메일 + 무엇을 찾는지)", () => {
  it("정리된 값: 앞뒤 공백 제거, 학교 이메일 소문자, 찾는 것은 중복 없이", () => {
    const v = validateAccountRequest({ ...good, kinds: ["password", "username", "password"] }, { schoolDomains: domains });
    expect(v).toEqual({ ok: true, value: { kinds: ["username", "password"], fullName: "홍길동", studentId: "202612345", schoolEmail: "hong@kangnam.ac.kr" } });
  });

  it("찾는 것이 없거나 모르는 값이면 거절", () => {
    expect(validateAccountRequest({ ...good, kinds: [] }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "kinds" });
    expect(validateAccountRequest({ ...good, kinds: ["admin"] }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "kinds" });
    expect(validateAccountRequest({ ...good, kinds: "password" }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "kinds" });
  });

  it("가입과 같은 규칙: 실명·학번 숫자·학교 메일 주소만", () => {
    expect(validateAccountRequest({ ...good, fullName: "1" }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "fullName" });
    expect(validateAccountRequest({ ...good, studentId: "12ab" }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "studentId" });
    expect(validateAccountRequest({ ...good, schoolEmail: "hong@gmail.com" }, { schoolDomains: domains })).toMatchObject({ ok: false, field: "schoolEmail" });
  });

  it("학교 이메일 도메인이 설정되지 않았으면 받지 않는다", () => {
    expect(validateAccountRequest(good, { schoolDomains: [] })).toMatchObject({ ok: false, field: "schoolEmail", code: "NOT_CONFIGURED" });
  });

  it("사람에게 안 보이는 칸(website)을 채운 자동 제출은 봇으로 본다", () => {
    expect(isBotSubmission({ ...good, website: "http://spam" })).toBe(true);
    expect(isBotSubmission({ ...good, website: "" })).toBe(false);
    expect(isBotSubmission(good)).toBe(false);
  });
});

describe("가입 정보와 대조", () => {
  const users = [
    row({ username: "hong12" }),
    row({ username: "kim01", user_id: "u-kim", full_name: "김철수", student_id: "202600001", school_email: "kim@kangnam.ac.kr" }),
  ];
  const req = { fullName: "홍길동", studentId: "202612345", schoolEmail: "hong@kangnam.ac.kr" };

  it("이름·학번·학교 이메일이 모두 같은 계정 하나", () => {
    expect(matchAccount(users, req)?.username).toBe("hong12");
  });

  it("이름은 띄어쓰기·영문 대소문자를 무시한다", () => {
    expect(matchAccount(users, { ...req, fullName: "홍 길동" })?.username).toBe("hong12");
    const en = [row({ username: "jane1", full_name: "Jane Doe" })];
    expect(matchAccount(en, { ...req, fullName: "jane doe" })?.username).toBe("jane1");
  });

  it("하나라도 다르면 일치 없음", () => {
    expect(matchAccount(users, { ...req, studentId: "202612346" })).toBeNull();
    expect(matchAccount(users, { ...req, schoolEmail: "other@kangnam.ac.kr" })).toBeNull();
    expect(matchAccount(users, { ...req, fullName: "홍길순" })).toBeNull();
  });

  it("가입 정보가 없는 계정(기존 테스터)은 일치하지 않는다", () => {
    expect(matchAccount([row({ full_name: null, student_id: null, school_email: null })], req)).toBeNull();
  });

  it("일치하지 않을 때 관리자가 볼 비슷한 계정: 학번·이메일·이름 중 일부가 같은 계정과 같은 항목", () => {
    const sim = similarAccounts(users, { ...req, studentId: "202612346" });
    expect(sim).toEqual([expect.objectContaining({ username: "hong12", same: ["name", "email"] })]);
    expect(similarAccounts(users, req)).toEqual([]); // 완전히 일치하면 비슷한 계정 목록에 넣지 않음
    expect(similarAccounts(users, { fullName: "없음이", studentId: "11111", schoolEmail: "none@kangnam.ac.kr" })).toEqual([]);
  });
});

describe("관리자 화면의 요청 한 줄", () => {
  const stored: StoredAccountRequest = {
    id: "r1",
    kinds: ["username", "password"],
    full_name: "홍길동",
    student_id: "202612345",
    school_email: "hong@kangnam.ac.kr",
    status: "open",
    created_at: "2026-11-29T01:00:00Z",
    handled_at: null,
  };

  it("지금 계정 목록으로 일치 계정을 다시 찾는다 (요청 뒤 탈퇴·정보 변경 반영)", () => {
    const r = toRequestRow(stored, [row({ username: "hong12", locked: true })]);
    expect(r.match).toEqual({ user_id: "u-hong12", username: "hong12", status: "approved", locked: true, role: "member" });
    expect(r.similar).toEqual([]);
    expect(toRequestRow(stored, []).match).toBeNull();
  });
});

describe("관리자 처리 요청", () => {
  it("done(처리 완료) / reject(정보 불일치 등으로 처리 안 함)만", () => {
    expect(parseRequestAction("2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", { action: "done" })).toEqual({ ok: true, id: "2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", status: "done" });
    expect(parseRequestAction("2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", { action: "reject" })).toMatchObject({ ok: true, status: "rejected" });
    expect(parseRequestAction("2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b", { action: "open" })).toMatchObject({ ok: false });
    expect(parseRequestAction("not-a-uuid", { action: "done" })).toMatchObject({ ok: false });
  });
});

describe("안내 메일 (관리자 메일 프로그램으로 여는 mailto)", () => {
  const decode = (href: string) => {
    const u = new URL(href);
    return { to: decodeURIComponent(u.pathname), subject: u.searchParams.get("subject") ?? "", body: u.searchParams.get("body") ?? "" };
  };

  it("가입한 학교 이메일로, 아이디와 임시 비밀번호를 담는다", () => {
    const m = decode(requestMailto({ to: "hong@kangnam.ac.kr", username: "hong12", tempPassword: "Temp1234", matched: true }));
    expect(m.to).toBe("hong@kangnam.ac.kr");
    expect(m.subject).toContain("GlobeBrief");
    expect(m.body).toContain("아이디: hong12");
    expect(m.body).toContain("임시 비밀번호: Temp1234");
    expect(m.body).toContain("비밀번호 변경");
  });

  it("아이디만 찾을 때는 비밀번호 줄이 없다", () => {
    const m = decode(requestMailto({ to: "hong@kangnam.ac.kr", username: "hong12", tempPassword: null, matched: true }));
    expect(m.body).toContain("아이디: hong12");
    expect(m.body).not.toContain("임시 비밀번호");
  });

  it("일치하는 계정이 없으면 아이디 없이 '찾지 못했다'는 안내", () => {
    const m = decode(requestMailto({ to: "x@kangnam.ac.kr", username: null, tempPassword: null, matched: false }));
    expect(m.body).toContain("찾지 못했습니다");
    expect(m.body).not.toContain("아이디:");
  });
});

it("요청은 접수 후 정해진 날짜가 지나면 지운다 (처리방침과 같은 값)", () => {
  expect(ACCOUNT_REQUEST_KEEP_DAYS).toBe(30);
});
