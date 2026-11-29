import { describe, expect, it, vi } from "vitest";
import { maskEmail, maskStudentId } from "@/lib/privacy-mask";

// 내 정보·설정 (2026-11-29): 설정 맨 위에 아이디·이름·학번·학교 이메일·가입일. (최근 로그인은 빼기로 결정)
// 학번·이메일은 처음엔 일부를 가린다 — 수업 발표·화면 공유 중에 설정을 열어도 그대로 드러나지 않게.

describe("학번 가리기", () => {
  it("앞 4자리와 끝 2자리만 보인다 (가린 자리 수는 그대로)", () => {
    expect(maskStudentId("202612345")).toBe("2026***45");
    expect(maskStudentId("123456789012")).toBe("1234******12");
  });
  it("짧은 학번(5~6자리)은 처음과 끝 1자리만", () => {
    expect(maskStudentId("12345")).toBe("1***5");
    expect(maskStudentId("123456")).toBe("1****6");
  });
});

describe("이메일 가리기", () => {
  it("@ 앞은 처음 2글자만, 도메인은 그대로", () => {
    expect(maskEmail("hong@kangnam.ac.kr")).toBe("ho**@kangnam.ac.kr");
    expect(maskEmail("abcdefgh@kangnam.ac.kr")).toBe("ab******@kangnam.ac.kr");
  });
  it("@ 앞이 2글자 이하이면 1글자만 보이고 적어도 한 자리는 가린다", () => {
    expect(maskEmail("ab@kangnam.ac.kr")).toBe("a*@kangnam.ac.kr");
    expect(maskEmail("a@kangnam.ac.kr")).toBe("a*@kangnam.ac.kr");
  });
  it("이메일 모양이 아니면 전부 가린다", () => {
    expect(maskEmail("not-an-email")).toBe("***");
  });
});

// ── 화면에 내보내는 내 정보 (userOf) ──
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({}) }));

const authUser = {
  id: "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40",
  email: "hong12@users.globebrief.invalid",
  created_at: "2026-11-20T03:00:00Z",
  last_sign_in_at: "2026-11-29T12:30:00Z",
  app_metadata: { member_status: "approved", member: { school_email: "hong@kangnam.ac.kr", full_name: "홍길동", student_id: "202612345" } },
};
const sb = {
  auth: { getUser: async () => ({ data: { user: authUser }, error: null }) },
  from: () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: { username: "hong12", birth_date: null, gender: null, plan: "free" }, error: null }) }),
    }),
  }),
};

describe("내 정보 (세션 계정 → 화면용 사용자 정보)", () => {
  it("본인의 학번·학교 이메일·가입일도 함께 보낸다 (본인 세션에서만 — 다른 사람 것은 보낼 길이 없다)", async () => {
    const { accountOf, userOf } = await import("@/lib/auth/server");
    const acc = await accountOf(sb as never);
    const user = await userOf(sb as never, acc);
    expect(user).toMatchObject({
      username: "hong12",
      fullName: "홍길동",
      studentId: "202612345",
      schoolEmail: "hong@kangnam.ac.kr",
      joinedAt: "2026-11-20T03:00:00Z",
      role: "member",
    });
    expect(user).not.toHaveProperty("lastSignInAt"); // 쓰지 않는 값은 보내지 않는다
  });

  it("가입 정보가 없는 기존 테스터 계정은 빈 값", async () => {
    const { accountOf, userOf } = await import("@/lib/auth/server");
    const legacy = { ...sb, auth: { getUser: async () => ({ data: { user: { ...authUser, app_metadata: { member_status: "approved" } } }, error: null }) } };
    const user = await userOf(legacy as never, await accountOf(legacy as never));
    expect(user).toMatchObject({ fullName: null, studentId: null, schoolEmail: null });
  });
});
