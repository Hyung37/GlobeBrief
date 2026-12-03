import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 코드 검토(2026-11-29)에서 찾은 로그인 남용 두 가지:
//  1) 로그인에는 시도 횟수 제한이 없었다 — 아무 아이디로 계속 보내면 Supabase가 우리 서버 IP 전체의 로그인을 막아
//     모든 회원이 로그인하지 못하게 된다(가입에는 제한이 있었다).
//  2) 잠금 확인 → 비밀번호 확인 → 틀린 횟수 +1이 따로따로라, 50번을 동시에 보내면 모두 잠금 확인을 통과해 50번 비밀번호를
//     시험할 수 있었다. 이제 비밀번호를 확인하기 **전에** DB에서 한 번에(원자적으로) 시도 1번을 쓰고, 3번째를 넘으면 시험하지 않는다.

const USER_ID = "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40";
const ADMIN_ID = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const MAX = 3;
const db = { failures: 0, locked: false, signIns: 0, password: "right123a", outage: false };
/** 관리자 계정의 app_metadata (예전에 잠긴 기록이 남아 있는 경우를 시험할 때 바꾼다) */
let adminMeta: Record<string, unknown> = {};

/** reserve_login_attempt / refund_login_attempt 와 같은 규칙 (한 번에 하나씩 처리되는 DB 갱신) */
const adminClient = {
  rpc: vi.fn(async (name: string, args: { p_user: string; p_max: number }) => {
    if (name === "reserve_login_attempt") {
      if (db.failures >= args.p_max) return { data: -1, error: null };
      db.failures += 1;
      if (db.failures >= args.p_max) db.locked = true;
      return { data: db.failures, error: null };
    }
    if (name === "refund_login_attempt") {
      db.failures = Math.max(0, db.failures - 1);
      if (db.failures < args.p_max) db.locked = false;
      return { data: db.failures, error: null };
    }
    return { data: null, error: { message: "unknown function" } };
  }),
  auth: {
    admin: {
      getUserById: vi.fn(async () => ({ data: { user: { id: USER_ID, app_metadata: { login_failures: db.failures } } }, error: null })),
      updateUserById: vi.fn(async (_id: string, attrs: { app_metadata?: Record<string, unknown> }) => {
        if (attrs.app_metadata && attrs.app_metadata.login_failures === null) {
          db.failures = 0;
          db.locked = false;
        }
        return { error: null };
      }),
    },
  },
};

const serverClient = {
  auth: {
    signInWithPassword: vi.fn(async ({ password }: { password: string }) => {
      db.signIns += 1;
      await new Promise((r) => setTimeout(r, 5)); // 동시에 들어온 요청이 서로 겹치게
      if (db.outage) return { data: {}, error: { status: 500, message: "auth down" } };
      return password === db.password ? { data: { user: { id: USER_ID } }, error: null } : { data: {}, error: { status: 400, message: "Invalid login credentials" } };
    }),
    signOut: vi.fn(async () => ({ error: null })),
  },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => adminClient }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => serverClient }));
vi.mock("@/lib/auth/session-cookie", () => ({ issueSessionMark: async () => {} }));
vi.mock("@/lib/auth/admin-users", () => ({
  findLoginAccount: async (_a: unknown, username: string) => {
    if (username === "broken") throw new Error("profiles lookup failed"); // 계정 조회 자체가 실패
    if (username === "boss1") return { id: ADMIN_ID, email: "boss1@users.globebrief.invalid", app_metadata: adminMeta };
    return username === "tester1" ? { id: USER_ID, email: "tester1@users.globebrief.invalid", app_metadata: { login_failures: db.failures } } : null;
  },
}));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<object>()),
  requireLiveMode: () => {},
  assertSameOriginJson: () => {},
  accountOf: async () => ({ id: USER_ID, email: "tester1@users.globebrief.invalid", username: "tester1", status: "approved", role: "member" }),
  userOf: async () => ({ username: "tester1" }),
}));
vi.mock("@/lib/api/http", async (orig) => ({
  ...(await orig<object>()),
  personalRepoOf: () => ({ listWatchlist: async () => ({ countries: [], stocks: [] }) }),
}));

let ipSeq = 0;
const login = (username: string, password: string, ip = `10.0.0.${++ipSeq % 250}`) =>
  new Request("http://localhost/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ username, password }),
  });
const codeOf = async (r: Response) => (r.status === 200 ? "OK" : ((await r.json()) as { error: { code: string } }).error.code);
const errorOf = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;

beforeEach(async () => {
  Object.assign(db, { failures: 0, locked: false, signIns: 0, outage: false });
  adminMeta = {};
  vi.clearAllMocks();
  vi.resetModules(); // 요청 제한기(메모리)를 테스트마다 새로
  vi.stubEnv("ADMIN_USER_IDS", ADMIN_ID);
});
afterEach(() => vi.unstubAllEnvs());

describe("login attempts are reserved before the password is checked", () => {
  it("8 wrong passwords sent at once: only 3 are actually tried, then the account is locked", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await Promise.all(Array.from({ length: 8 }, (_, i) => POST(login("tester1", `wrong${i}pass`))));
    const codes = await Promise.all(res.map(codeOf));
    expect(db.signIns).toBe(MAX);
    expect(db.failures).toBe(MAX);
    expect(codes.filter((c) => c === "ACCOUNT_LOCKED").length).toBeGreaterThanOrEqual(8 - MAX);
    // 잠긴 뒤에는 맞는 비밀번호도 시험하지 않는다
    expect(await codeOf(await POST(login("tester1", db.password)))).toBe("ACCOUNT_LOCKED");
    expect(db.signIns).toBe(MAX);
  });

  it("two wrong then the right password logs in and clears the count", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    expect(await codeOf(await POST(login("tester1", "wrong1pass")))).toBe("WRONG_PASSWORD");
    expect(await codeOf(await POST(login("tester1", "wrong2pass")))).toBe("WRONG_PASSWORD");
    expect(await codeOf(await POST(login("tester1", db.password)))).toBe("OK");
    expect(db.failures).toBe(0);
  });

  it("the third wrong password locks at once", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    await POST(login("tester1", "wrong1pass"));
    await POST(login("tester1", "wrong2pass"));
    expect(await codeOf(await POST(login("tester1", "wrong3pass")))).toBe("ACCOUNT_LOCKED");
  });

  it("an auth-service outage does not use up an attempt", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    db.outage = true;
    for (let i = 0; i < 5; i++) await POST(login("tester1", db.password));
    expect(db.failures).toBe(0);
  });
});

// 2026-11-29 결정: 아이디가 없으면 "존재하지 않는 아이디", 아이디가 있고 비밀번호가 틀리면 "비밀번호가 틀렸습니다(남은 기회)".
// 없는 아이디에는 비밀번호를 맞출 계정이 없으므로 "아이디가 틀리고 비밀번호는 맞음"·"둘 다 틀림"은 구분할 수 없다 → 같은 문구.
describe("login failure messages tell which part is wrong", () => {
  it("existing ID + wrong password → WRONG_PASSWORD with the chances left before the lock", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const first = await POST(login("tester1", "wrong1pass"));
    expect(first.status).toBe(401);
    expect(await errorOf(first)).toEqual({ code: "WRONG_PASSWORD", message: "비밀번호가 틀렸습니다. 2번 더 틀리면 계정이 잠깁니다.", retryable: false });
    expect((await errorOf(await POST(login("tester1", "wrong2pass")))).message).toContain("1번 더");
  });

  it("unknown ID → UNKNOWN_USERNAME (no attempt is counted anywhere)", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(login("nosuchuser", "anything1"));
    expect(res.status).toBe(401);
    const e = await errorOf(res);
    expect(e.code).toBe("UNKNOWN_USERNAME");
    expect(e.message).toContain("존재하지 않는 아이디");
    expect(adminClient.rpc).not.toHaveBeenCalled();
  });

  it("an ID that isn't even well-formed is also unknown", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    expect(await codeOf(await POST(login("1x", "whatever1")))).toBe("UNKNOWN_USERNAME");
  });

  it("if the account lookup itself fails, it does not claim the ID is missing (generic message)", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    expect(await codeOf(await POST(login("broken", "whatever1")))).toBe("INVALID_CREDENTIALS");
  });

  it("an empty password asks for the password", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(login("tester1", ""));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toBe("비밀번호를 입력해 주세요.");
    expect(db.signIns).toBe(0);
  });
});

describe("login is rate limited", () => {
  it("one IP trying many usernames is stopped before Supabase is asked", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { LOGIN_LIMITS } = await import("@/lib/auth/rate-limit");
    const codes: string[] = [];
    for (let i = 0; i < LOGIN_LIMITS.perIp + 3; i++) codes.push(await codeOf(await POST(login(`nobody${i}`, "whatever1", "203.0.113.7"))));
    expect(codes.slice(0, LOGIN_LIMITS.perIp).every((c) => c === "UNKNOWN_USERNAME")).toBe(true);
    expect(codes.slice(LOGIN_LIMITS.perIp)).toEqual(["TOO_MANY_ATTEMPTS", "TOO_MANY_ATTEMPTS", "TOO_MANY_ATTEMPTS"]);
    expect(db.signIns).toBe(LOGIN_LIMITS.perIp);
  });

  it("one username tried from many IPs is stopped too", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { LOGIN_LIMITS } = await import("@/lib/auth/rate-limit");
    const codes: string[] = [];
    for (let i = 0; i < LOGIN_LIMITS.perUsername + 2; i++) codes.push(await codeOf(await POST(login("someone", "whatever1", `198.51.100.${i}`))));
    expect(codes.slice(LOGIN_LIMITS.perUsername)).toEqual(["TOO_MANY_ATTEMPTS", "TOO_MANY_ATTEMPTS"]);
  });
});

// 2026-12-03 결정: 관리자 계정(ADMIN_USER_IDS)은 틀려도 잠기지 않고 아이디별 횟수 제한도 받지 않는다.
// 관리자 아이디만 알면 누구든 3번 틀려 관리자를 잠글 수 있었고, 잠금을 풀어 줄 사람이 관리자뿐이라 Supabase에서 직접 고쳐야 했다.
// IP별 제한은 남긴다 — 마구 보내는 쪽 IP만 막고, Supabase가 우리 서버 IP 전체를 막는 것(모든 회원 로그인 불가)을 막는다.
describe("the admin account is never locked out", () => {
  it("wrong passwords are never counted or locked, and the right one still works", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    for (let i = 0; i < MAX + 3; i++) {
      const e = await errorOf(await POST(login("boss1", `wrong${i}pass`)));
      expect(e.code).toBe("WRONG_PASSWORD");
      expect(e.message).toBe("비밀번호가 틀렸습니다."); // 남은 기회·잠금 안내 없음
    }
    expect(adminClient.rpc).not.toHaveBeenCalled();
    expect(adminClient.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect(await codeOf(await POST(login("boss1", db.password)))).toBe("OK");
  });

  it("an old lock record on the admin account does not block the right password", async () => {
    adminMeta = { login_failures: MAX, locked_at: "2026-12-01T00:00:00.000Z" };
    const { POST } = await import("@/app/api/auth/login/route");
    expect(await codeOf(await POST(login("boss1", db.password)))).toBe("OK");
  });

  it("is not stopped by the per-username limit", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { LOGIN_LIMITS } = await import("@/lib/auth/rate-limit");
    const codes: string[] = [];
    for (let i = 0; i < LOGIN_LIMITS.perUsername + 2; i++) codes.push(await codeOf(await POST(login("boss1", "wrong1pass", `198.51.100.${i}`))));
    expect(codes).not.toContain("TOO_MANY_ATTEMPTS");
    expect(await codeOf(await POST(login("boss1", db.password, "198.51.100.200")))).toBe("OK");
  });

  it("the per-IP limit still applies (protects Supabase from blocking our server for everyone)", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const { LOGIN_LIMITS } = await import("@/lib/auth/rate-limit");
    const codes: string[] = [];
    for (let i = 0; i < LOGIN_LIMITS.perIp + 1; i++) codes.push(await codeOf(await POST(login("boss1", "wrong1pass", "203.0.113.9"))));
    expect(codes.at(-1)).toBe("TOO_MANY_ATTEMPTS");
  });

  it("an ordinary member is still locked on the third wrong password", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    await POST(login("tester1", "wrong1pass"));
    await POST(login("tester1", "wrong2pass"));
    expect(await codeOf(await POST(login("tester1", "wrong3pass")))).toBe("ACCOUNT_LOCKED");
  });
});
