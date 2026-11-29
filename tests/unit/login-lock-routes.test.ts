import { beforeEach, describe, expect, it, vi } from "vitest";

// 로그인 잠금·비밀번호 변경 경로를 Supabase Auth와 같은 규칙의 가짜로 확인한다 (2026-11-29 실제 확인한 동작):
//  - admin.updateUserById의 app_metadata는 **병합**된다. 보내지 않은 키는 그대로 남고, null을 보낸 키만 지워진다.
//    (테스트 계정으로 확인: 키를 빼고 보낸 재설정은 200인데 login_failures 3이 그대로 남았고, null로 보내자 지워졌다)
//  - 관리자 키로 비밀번호를 바꾸면 그 계정의 로그인(세션)이 **모두** 끊긴다 — 비밀번호를 바꾼 이 기기도.

const USER_ID = "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40";
const EMAIL = "tester1@users.globebrief.invalid";

type Meta = Record<string, unknown>;
const auth = {
  meta: {} as Meta,
  password: "old1234a",
  sessions: new Set<string>(),
};

/** Supabase Auth의 app_metadata 갱신 규칙: 병합, null이면 지움 */
function mergeAppMeta(stored: Meta, update: Meta): Meta {
  const out = { ...stored };
  for (const [k, v] of Object.entries(update)) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

const adminClient = {
  auth: {
    admin: {
      getUserById: vi.fn(async () => ({ data: { user: { id: USER_ID, email: EMAIL, app_metadata: { ...auth.meta } } }, error: null })),
      updateUserById: vi.fn(async (_id: string, attrs: { password?: string; app_metadata?: Meta }) => {
        if (attrs.app_metadata) auth.meta = mergeAppMeta(auth.meta, attrs.app_metadata);
        if (attrs.password) {
          auth.password = attrs.password;
          auth.sessions.clear(); // 관리자 키로 비밀번호를 바꾸면 모든 세션이 끊긴다
        }
        return { data: { user: { id: USER_ID } }, error: null };
      }),
    },
  },
};

/** 요청 쿠키를 가진 서버 클라이언트 = "이 기기" */
const thisDevice = {
  auth: {
    signInWithPassword: vi.fn(async ({ password }: { email: string; password: string }) => {
      if (password !== auth.password) return { data: { user: null }, error: { status: 400, message: "Invalid login credentials" } };
      auth.sessions.add("this-device");
      return { data: { user: { id: USER_ID } }, error: null };
    }),
    signOut: vi.fn(async ({ scope }: { scope: "local" | "others" | "global" }) => {
      if (scope === "others") for (const s of [...auth.sessions]) if (s !== "this-device") auth.sessions.delete(s);
      if (scope === "local") auth.sessions.delete("this-device");
      if (scope === "global") auth.sessions.clear();
      return { error: null };
    }),
  },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => adminClient }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => thisDevice }));
vi.mock("@/lib/auth/session-cookie", () => ({ clearSessionMark: vi.fn(async () => {}), issueSessionMark: vi.fn(async () => {}) }));
// 현재 비밀번호 확인용 별도 클라이언트 (세션 쿠키와 따로)
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: async ({ password }: { password: string }) =>
        password === auth.password ? { data: { user: { id: USER_ID } }, error: null } : { data: { user: null }, error: { status: 400 } },
      signOut: async () => ({ error: null }),
    },
  }),
}));
vi.mock("@/lib/config", async (orig) => ({ ...(await orig<object>()), getServerConfig: () => ({ mode: "live", supabaseUrl: "https://x.supabase.co", supabaseKey: "pk" }) }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<object>()),
  requireLiveMode: () => {},
  assertSameOriginJson: () => {},
  accountOf: async () => ({ id: USER_ID, email: EMAIL, username: "tester1", status: "approved", role: "member" }),
  requireAdmin: async () => ({ id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", email: null, username: "admin1", status: "approved", role: "admin" }),
}));

const post = (body: unknown) => new Request("http://localhost/api/auth/change-password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  auth.meta = { provider: "email", member_status: "approved", login_failures: 2 };
  auth.password = "old1234a";
  auth.sessions = new Set(["this-device", "other-device"]);
  vi.clearAllMocks();
});

describe("잠금 기록 지우기는 Supabase의 병합 규칙에서도 실제로 지워진다", () => {
  it("관리자 재설정·로그인 성공에 쓰는 withLoginReset을 병합해도 잠금이 풀리고 다른 값은 남는다", async () => {
    const { withLoginReset, loginLockOf } = await import("@/lib/auth/member");
    const stored = { provider: "email", member_status: "approved", login_failures: 3, locked_at: "2026-11-28T14:28:37Z" };
    const after = mergeAppMeta(stored, withLoginReset(stored));
    expect(loginLockOf(after)).toEqual({ failures: 0, locked: false });
    expect(after).toEqual({ provider: "email", member_status: "approved" });
  });
});

describe("설정 → 비밀번호 변경", () => {
  it("이 기기는 로그인 상태로 남고, 다른 기기는 끊기고, 틀린 기록도 지워진다", async () => {
    const { POST } = await import("@/app/api/auth/change-password/route");
    const res = await POST(post({ currentPassword: "old1234a", newPassword: "new1234b" }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ changed: true, signedIn: true });
    expect(auth.password).toBe("new1234b");
    expect([...auth.sessions]).toEqual(["this-device"]);
    expect(auth.meta.login_failures).toBeUndefined();
    expect(auth.meta.member_status).toBe("approved");
  });

  it("관리자가 정해 준 임시 비밀번호를 바꾸면 '임시 비밀번호' 표시가 지워진다", async () => {
    auth.meta = { ...auth.meta, temp_password: true };
    const { POST } = await import("@/app/api/auth/change-password/route");
    expect((await POST(post({ currentPassword: "old1234a", newPassword: "new1234b" }))).status).toBe(200);
    expect(auth.meta.temp_password).toBeUndefined();
  });

  it("바꾼 뒤 이 기기 다시 로그인이 실패하면(예: 시도 과다 429) 성공으로만 답하지 않고 '다시 로그인'을 알린다", async () => {
    // 2026-11-29 리뷰: 예전엔 다시 로그인 실패를 로그로만 남기고 changed:true — 화면은 성공인데 이 기기는 로그아웃돼 있었다
    thisDevice.auth.signInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { status: 429, message: "Too many requests" } });
    const { POST } = await import("@/app/api/auth/change-password/route");
    const res = await POST(post({ currentPassword: "old1234a", newPassword: "new1234b" }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ changed: true, signedIn: false }); // 비밀번호는 바뀌었고, 이 기기는 다시 로그인 필요
    expect(auth.password).toBe("new1234b");
    expect(thisDevice.auth.signOut).not.toHaveBeenCalledWith({ scope: "others" }); // 세션이 없으니 다른 기기 끊기를 시도하지 않음
    const { clearSessionMark } = await import("@/lib/auth/session-cookie");
    expect(clearSessionMark).toHaveBeenCalled();
  });

  it("현재 비밀번호가 틀리면 아무것도 바꾸지 않는다", async () => {
    const { POST } = await import("@/app/api/auth/change-password/route");
    const res = await POST(post({ currentPassword: "wrong123a", newPassword: "new1234b" }));
    expect(res.status).toBe(401);
    expect(auth.password).toBe("old1234a");
    expect([...auth.sessions].sort()).toEqual(["other-device", "this-device"]);
    expect(adminClient.auth.admin.updateUserById).not.toHaveBeenCalled();
  });
});

describe("관리자 비밀번호 재설정 (/api/admin/users/[id] reset_password)", () => {
  const req = (b: unknown) => new Request(`http://localhost/api/admin/users/${USER_ID}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const ctx = { params: Promise.resolve({ id: USER_ID }) };

  it("비밀번호를 바꾸고 잠금을 풀며, 로그인하면 '지금 바꿔 주세요'가 뜨도록 임시 비밀번호 표시를 켠다", async () => {
    auth.meta = { provider: "email", member_status: "approved", login_failures: 3, locked_at: "t" };
    const { POST } = await import("@/app/api/admin/users/[id]/route");
    const res = await POST(req({ action: "reset_password", password: "Temp1234x" }), ctx);
    expect(res.status).toBe(200);
    expect(auth.password).toBe("Temp1234x");
    expect(auth.meta).toEqual({ provider: "email", member_status: "approved", temp_password: true });
    expect(auth.sessions.size).toBe(0); // 관리자 키로 바꾸면 그 회원의 기존 로그인은 모두 끊긴다
  });
});
