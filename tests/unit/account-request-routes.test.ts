import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminUserRow } from "@/lib/auth/member";
import type { StoredAccountRequest } from "@/lib/auth/account-request";

// 아이디·비밀번호 찾기 요청 API (2026-11-29).
//  - POST /api/auth/account-request (로그인 없이): 일치하든 안 하든 같은 답 — 화면으로 남의 아이디·가입 여부를 알아낼 수 없게
//  - GET/POST /api/admin/account-requests: 관리자만, 세션으로 확인

const ADMIN_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const users: AdminUserRow[] = [
  {
    user_id: "0b9f3c2e-1d4a-4c8e-9f6b-2a7d5e1c3b40",
    username: "hong12",
    full_name: "홍길동",
    student_id: "202612345",
    school_email: "hong@kangnam.ac.kr",
    status: "approved",
    role: "member",
    locked: true,
    created_at: "2026-11-20T00:00:00Z",
  },
];

const store = {
  open: 0,
  saved: [] as unknown[],
  rows: [] as StoredAccountRequest[],
  handled: true,
};
const auth = { admin: true };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/auth/admin-users", () => ({
  listAllUsers: vi.fn(async () => users),
  toAdminRow: (u: AdminUserRow) => u,
}));
vi.mock("@/lib/auth/account-requests-store", () => ({
  openRequestCount: vi.fn(async () => store.open),
  saveRequest: vi.fn(async (_a: unknown, r: unknown) => void store.saved.push(r)),
  listRequests: vi.fn(async () => store.rows),
  setRequestStatus: vi.fn(async () => store.handled),
  purgeOldRequests: vi.fn(async () => {}),
}));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<object>()),
  requireLiveMode: () => {},
  assertSameOriginJson: () => {},
  requireAdmin: async () => {
    // 부를 때 불러온다 (http ↔ auth/server가 서로를 불러, 모의 설정 안에서 미리 부르면 멈춘다)
    const { ApiError } = await import("@/lib/api/http");
    if (!auth.admin) throw new ApiError(403, "FORBIDDEN", "관리자만 쓸 수 있습니다.");
    return { id: ADMIN_ID, role: "admin", status: "approved" };
  },
}));

let ipSeq = 0;
const post = (body: unknown, ip = `10.1.0.${++ipSeq % 250}`) =>
  new Request("http://localhost/api/auth/account-request", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
const body = { kinds: ["password"], fullName: "홍길동", studentId: "202612345", schoolEmail: "hong@kangnam.ac.kr" };
const errorOf = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;

beforeEach(() => {
  Object.assign(store, { open: 0, saved: [], rows: [], handled: true });
  auth.admin = true;
  vi.stubEnv("NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS", "kangnam.ac.kr");
  vi.clearAllMocks();
  vi.resetModules(); // 요청 제한기(메모리)를 테스트마다 새로
});

describe("POST /api/auth/account-request", () => {
  it("일치하는 계정이 있든 없든 똑같이 '받았습니다'만 답하고, 아이디는 응답에 없다", async () => {
    const { POST } = await import("@/app/api/auth/account-request/route");
    const hit = await POST(post(body));
    const miss = await POST(post({ ...body, studentId: "202699999", schoolEmail: "nobody@kangnam.ac.kr" }));
    expect(hit.status).toBe(200);
    expect(miss.status).toBe(200);
    const [a, b] = [await hit.json(), await miss.json()];
    expect(a.data).toEqual({ received: true });
    expect(b.data).toEqual({ received: true });
    expect(JSON.stringify(a)).not.toContain("hong12");
    // 저장할 때는 일치한 계정을 기록한다 (탈퇴하면 요청도 함께 지워지게)
    expect(store.saved).toEqual([
      { kinds: ["password"], fullName: "홍길동", studentId: "202612345", schoolEmail: "hong@kangnam.ac.kr", userId: users[0].user_id },
      { kinds: ["password"], fullName: "홍길동", studentId: "202699999", schoolEmail: "nobody@kangnam.ac.kr", userId: null },
    ]);
  });

  it("숨은 칸을 채운 자동 제출은 저장하지 않고 같은 답", async () => {
    const { POST } = await import("@/app/api/auth/account-request/route");
    const res = await POST(post({ ...body, website: "spam" }));
    expect((await res.json()).data).toEqual({ received: true });
    expect(store.saved).toEqual([]);
  });

  it("입력이 틀리면 400 (이건 계정과 무관한 형식 오류라 알려 줘도 된다)", async () => {
    const { POST } = await import("@/app/api/auth/account-request/route");
    const res = await POST(post({ ...body, schoolEmail: "hong@gmail.com" }));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("INVALID_INPUT");
    expect(store.saved).toEqual([]);
  });

  it("처리를 기다리는 요청이 한도를 넘으면 받지 않는다", async () => {
    const { POST } = await import("@/app/api/auth/account-request/route");
    const { ACCOUNT_REQUEST_LIMITS } = await import("@/lib/auth/account-request");
    store.open = ACCOUNT_REQUEST_LIMITS.maxOpen;
    const res = await POST(post(body));
    expect(res.status).toBe(429);
    expect((await errorOf(res)).code).toBe("TOO_MANY_REQUESTS");
    expect(store.saved).toEqual([]);
  });

  it("같은 IP가 짧은 시간에 여러 번 보내면 막는다", async () => {
    const { POST } = await import("@/app/api/auth/account-request/route");
    const { ACCOUNT_REQUEST_LIMITS } = await import("@/lib/auth/account-request");
    const codes: number[] = [];
    for (let i = 0; i < ACCOUNT_REQUEST_LIMITS.perIp + 1; i++) codes.push((await POST(post(body, "203.0.113.9"))).status);
    expect(codes.slice(0, ACCOUNT_REQUEST_LIMITS.perIp).every((c) => c === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });

  it("학교 이메일 도메인이 설정되지 않았으면 받지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS", "");
    const { POST } = await import("@/app/api/auth/account-request/route");
    const res = await POST(post(body));
    expect(res.status).toBe(503);
    expect((await errorOf(res)).code).toBe("NOT_CONFIGURED");
  });
});

describe("GET /api/admin/account-requests", () => {
  const stored: StoredAccountRequest = {
    id: "2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b",
    kinds: ["username", "password"],
    full_name: "홍길동",
    student_id: "202612345",
    school_email: "hong@kangnam.ac.kr",
    status: "open",
    created_at: "2026-11-29T01:00:00Z",
    handled_at: null,
  };

  it("관리자가 아니면 403", async () => {
    auth.admin = false;
    const { GET } = await import("@/app/api/admin/account-requests/route");
    const res = await GET(new Request("http://localhost/api/admin/account-requests"));
    expect(res.status).toBe(403);
  });

  it("요청마다 지금 계정 목록과 대조한 결과를 붙인다 (개인정보라 저장 안 되는 응답)", async () => {
    store.rows = [stored];
    const { GET } = await import("@/app/api/admin/account-requests/route");
    const res = await GET(new Request("http://localhost/api/admin/account-requests"));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const rows = (await res.json()).data;
    expect(rows).toHaveLength(1);
    expect(rows[0].match).toMatchObject({ username: "hong12", locked: true });
  });

  it("?count=1: 처리할 요청 수만 (계정 목록은 읽지 않는다 — 메뉴 배지용)", async () => {
    store.open = 4;
    const { GET } = await import("@/app/api/admin/account-requests/route");
    const res = await GET(new Request("http://localhost/api/admin/account-requests?count=1"));
    expect((await res.json()).data).toEqual({ open: 4 });
    const { listAllUsers } = await import("@/lib/auth/admin-users");
    expect(listAllUsers).not.toHaveBeenCalled();
  });
});

describe("POST /api/admin/account-requests/[id]", () => {
  const id = "2b1f6a0e-3c4d-4e5f-8a9b-0c1d2e3f4a5b";
  const req = (b: unknown) => new Request(`http://localhost/api/admin/account-requests/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const ctx = { params: Promise.resolve({ id }) };

  it("처리 완료: 처리한 관리자는 세션에서 정한다", async () => {
    const { POST } = await import("@/app/api/admin/account-requests/[id]/route");
    const res = await POST(req({ action: "done", actor: "someone-else" }), ctx);
    expect(res.status).toBe(200);
    const { setRequestStatus } = await import("@/lib/auth/account-requests-store");
    expect(setRequestStatus).toHaveBeenCalledWith(expect.anything(), id, "done", ADMIN_ID);
  });

  it("이미 처리한 요청이면 409", async () => {
    store.handled = false;
    const { POST } = await import("@/app/api/admin/account-requests/[id]/route");
    const res = await POST(req({ action: "reject" }), ctx);
    expect(res.status).toBe(409);
  });

  it("관리자가 아니면 403, 모르는 action은 400", async () => {
    const { POST } = await import("@/app/api/admin/account-requests/[id]/route");
    expect((await POST(req({ action: "open" }), ctx)).status).toBe(400);
    auth.admin = false;
    expect((await POST(req({ action: "done" }), ctx)).status).toBe(403);
  });
});
