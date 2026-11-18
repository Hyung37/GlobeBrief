import "server-only";
// 로그인 API 공통: 모드 확인, 같은 출처 JSON 검사, 세션 사용자 정보.
import { ApiError } from "../api/http";
import { getServerConfig } from "../config";
import { createSupabaseServerClient } from "../supabase/server";
import { ageOn, usernameFromEmail, type Gender, type PublicUser } from "./rules";
import { parsePlan, subscriberAccess, type Plan } from "./plan";
import { adminAccess, memberAccess, parseRole, parseStatus, type MemberStatus, type Role } from "./member";

export function requireLiveMode() {
  if (getServerConfig().mode === "demo")
    throw new ApiError(409, "DEMO_MODE", "시연 모드에는 로그인이 없습니다. DATA_MODE=live와 Supabase 설정이 필요합니다.");
}

/**
 * 상태를 바꾸는 요청은 같은 사이트에서 보낸 JSON만 받는다
 * (다른 사이트의 폼 전송·위조 요청 차단 — JSON Content-Type은 교차 출처에서 사전 확인이 필요하다).
 */
export function assertSameOriginJson(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) throw new ApiError(403, "FORBIDDEN", "허용되지 않은 요청입니다.");
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ApiError(415, "UNSUPPORTED", "JSON 요청만 받습니다.");
}

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * 세션 사용자의 요금제 (RLS: 본인 profiles 행만 읽힌다). 못 읽으면 free — 구독자로 잘못 보지 않는다.
 * 가입 정보와 따로 읽어서, plan 칸 마이그레이션 전 DB에서도 아이디·생년월일은 그대로 나온다.
 */
async function planOf(sb: ServerClient, userId: string): Promise<Plan> {
  const { data, error } = await sb.from("profiles").select("plan").eq("user_id", userId).maybeSingle();
  return error ? "free" : parsePlan(data?.plan);
}

/** 세션 계정 (서버 판단용). 사용자 ID·상태·역할은 세션과 DB에서만 얻는다 — 요청 본문 X (AGENTS 원칙 4) */
export interface SessionAccount {
  id: string;
  email: string | null;
  status: MemberStatus;
  role: Role;
  plan: Plan;
}

/** 이 클라이언트의 세션 계정 (방금 로그인한 클라이언트를 그대로 넘길 수 있다) */
export async function accountOf(sb: ServerClient): Promise<SessionAccount | null> {
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return null;
  // RLS: 본인 profiles 행만 읽힌다. 못 읽으면(마이그레이션 전 등) 승인 안 된 것으로 본다 — 잠그는 쪽으로
  const [{ data: p, error: pe }, plan] = await Promise.all([
    sb.from("profiles").select("status,role").eq("user_id", data.user.id).maybeSingle(),
    planOf(sb, data.user.id),
  ]);
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    status: pe ? "pending" : parseStatus(p?.status),
    role: pe ? "member" : parseRole(p?.role),
    plan,
  };
}

/** 세션 계정 (승인 대기도 포함). 로그인 안 했으면 null */
export async function sessionAccount(): Promise<SessionAccount | null> {
  return accountOf(await createSupabaseServerClient());
}

/** 화면에 내보내는 사용자 정보. **승인된 회원만** — 승인 대기 세션은 로그인 전과 같게 null */
export async function sessionUser(): Promise<PublicUser | null> {
  const sb = await createSupabaseServerClient();
  const acc = await accountOf(sb);
  if (!acc || acc.status !== "approved") return null;
  const { data: p } = await sb.from("profiles").select("username,birth_date,gender,full_name").eq("user_id", acc.id).maybeSingle();
  const birthDate = (p?.birth_date as string | null) ?? null;
  return {
    username: (p?.username as string | null) ?? usernameFromEmail(acc.email) ?? acc.email ?? "user",
    birthDate,
    gender: (p?.gender as Gender | null) ?? null,
    age: birthDate ? ageOn(birthDate) : null,
    plan: acc.plan,
    role: acc.role,
    fullName: (p?.full_name as string | null) ?? null,
  };
}

/**
 * 회원 전용 자료(뉴스·기사·주가·AI 브리핑·비행기·관심)를 줘도 되는지 (서버 최종 판단, lib/auth/member.ts).
 * 시연 모드는 잠그지 않는다(null). 안 되면 401(로그인 필요)·403(승인 대기) ApiError.
 */
export async function requireMember(): Promise<SessionAccount | null> {
  const mode = getServerConfig().mode;
  if (mode === "demo") return null;
  const acc = await sessionAccount();
  const access = memberAccess({ mode, signedIn: !!acc, status: acc?.status ?? null });
  if (!access.ok) throw new ApiError(access.status, access.code, access.message);
  return acc;
}

/** 관리자 기능(가입 승인·회원 삭제). 승인된 관리자의 세션 계정을 돌려준다 */
export async function requireAdmin(): Promise<SessionAccount> {
  const mode = getServerConfig().mode;
  const acc = mode === "live" ? await sessionAccount() : null;
  const access = adminAccess({ mode, signedIn: !!acc, status: acc?.status ?? null, role: acc?.role ?? null });
  if (!access.ok) throw new ApiError(access.status, access.code, access.message);
  return acc!;
}

/**
 * 구독자 전용 자료를 줘도 되는지 (서버 최종 판단). 사용자·요금제는 세션에서만 얻는다(요청 본문 X — AGENTS 원칙 4).
 * 안 되면 401(로그인 필요)·403(구독자 아님·시연 모드) ApiError.
 */
export async function requireSubscriber(): Promise<void> {
  const mode = getServerConfig().mode;
  const acc = mode === "live" ? await sessionAccount() : null;
  const access = subscriberAccess({ mode, signedIn: !!acc, plan: acc?.plan ?? null });
  if (!access.ok) throw new ApiError(access.status, access.code, access.message);
}
