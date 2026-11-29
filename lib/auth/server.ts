import "server-only";
// 로그인 API 공통: 모드 확인, 같은 출처 JSON 검사, 세션 사용자 정보.
import { ApiError } from "../api/http";
import { getServerConfig } from "../config";
import { createSupabaseServerClient } from "../supabase/server";
import { ageOn, usernameFromEmail, type Gender, type PublicUser } from "./rules";
import { parsePlan, subscriberAccess, type Plan } from "./plan";
import { adminAccess, isTempPassword, memberAccess, memberInfoOf, memberStatusOf, parseAdminIds, roleOf, type MemberStatus, type Role } from "./member";

export function requireLiveMode() {
  if (getServerConfig().mode === "demo")
    throw new ApiError(409, "DEMO_MODE", "시연 모드에는 로그인이 없습니다. DATA_MODE=live와 Supabase 설정이 필요합니다.");
}

/**
 * 상태를 바꾸는 요청은 같은 사이트에서 보낸 JSON만 받는다
 * (다른 사이트의 폼 전송·위조 요청 차단 — JSON Content-Type은 교차 출처에서 사전 확인이 필요하다).
 */
const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return null; // "null"(샌드박스 iframe 등)·이상한 값 → 다른 출처로 본다
  }
};
export function assertSameOriginJson(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && hostOf(origin) !== req.headers.get("host")) throw new ApiError(403, "FORBIDDEN", "허용되지 않은 요청입니다.");
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ApiError(415, "UNSUPPORTED", "JSON 요청만 받습니다.");
}

export type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * 세션 사용자의 요금제 (RLS: 본인 profiles 행만 읽힌다). 못 읽으면 free — 구독자로 잘못 보지 않는다.
 * 필요한 곳(화면용 사용자 정보·구독자 전용 확인)에서만 읽는다 — 회원 확인마다 DB를 부르지 않게.
 */
async function planOf(sb: ServerClient, userId: string): Promise<Plan> {
  const { data, error } = await sb.from("profiles").select("plan").eq("user_id", userId).maybeSingle();
  return error ? "free" : parsePlan(data?.plan);
}

/** 세션 계정 (서버 판단용). 사용자 ID·상태·역할은 세션(검증된 getUser)과 서버 환경 변수에서만 얻는다 — 요청 본문 X (AGENTS 원칙 4) */
export interface SessionAccount {
  id: string;
  email: string | null;
  username: string | null;
  /** 가입 때 입력한 이름·학번·학교 이메일 (app_metadata.member, 기존 테스터 계정은 없음) */
  fullName: string | null;
  studentId: string | null;
  schoolEmail: string | null;
  /** 가입(계정 생성) 시각 */
  joinedAt: string | null;
  status: MemberStatus;
  role: Role;
  /** 관리자가 재설정한 임시 비밀번호로 로그인한 상태 (본인이 바꾸면 false) */
  tempPassword: boolean;
}

/**
 * 이 클라이언트의 세션 계정 (방금 로그인한 클라이언트를 그대로 넘길 수 있다). Supabase Auth 확인(getUser) 한 번뿐, DB 조회 없음.
 * 승인 상태: Auth app_metadata(사용자가 못 고침, lib/auth/member.ts). 관리자: 서버 환경 변수 ADMIN_USER_IDS(계정 고유 ID)
 */
export async function accountOf(sb: ServerClient): Promise<SessionAccount | null> {
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return null;
  const username = usernameFromEmail(data.user.email);
  const info = memberInfoOf(data.user.app_metadata);
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    username,
    fullName: info.fullName,
    studentId: info.studentId,
    schoolEmail: info.schoolEmail,
    joinedAt: data.user.created_at ?? null,
    status: memberStatusOf(data.user),
    role: roleOf(data.user.id, parseAdminIds(process.env.ADMIN_USER_IDS)),
    tempPassword: isTempPassword(data.user.app_metadata),
  };
}

/** 세션 계정 (승인 대기도 포함). 로그인 안 했으면 null */
export async function sessionAccount(): Promise<SessionAccount | null> {
  return accountOf(await createSupabaseServerClient());
}

/**
 * 화면에 내보내는 사용자 정보 (이미 확인한 세션 계정으로). **승인된 회원만** — 승인 대기는 로그인 전과 같게 null.
 * 학번·학교 이메일도 본인 세션에만 보낸다(설정의 내 정보, 화면에서는 처음엔 일부를 가림). 다른 회원의 정보를 주는 길은 없다.
 */
export async function userOf(sb: ServerClient, acc: SessionAccount | null): Promise<PublicUser | null> {
  if (!acc || acc.status !== "approved") return null;
  const [{ data: p }, plan] = await Promise.all([
    sb.from("profiles").select("username,birth_date,gender").eq("user_id", acc.id).maybeSingle(),
    planOf(sb, acc.id),
  ]);
  const birthDate = (p?.birth_date as string | null) ?? null;
  return {
    username: (p?.username as string | null) ?? acc.username ?? acc.email ?? "user",
    birthDate,
    gender: (p?.gender as Gender | null) ?? null,
    age: birthDate ? ageOn(birthDate) : null,
    plan,
    role: acc.role,
    fullName: acc.fullName,
    studentId: acc.studentId,
    schoolEmail: acc.schoolEmail,
    joinedAt: acc.joinedAt,
    tempPassword: acc.tempPassword,
  };
}

/**
 * 회원 전용 자료(뉴스·기사·주가·AI 브리핑·비행기·관심)를 줘도 되는지 (서버 최종 판단, lib/auth/member.ts).
 * 시연 모드는 잠그지 않는다(null). 안 되면 401(로그인 필요)·403(승인 대기) ApiError.
 * 이어서 같은 요청에서 DB를 읽을 클라이언트가 있으면 넘긴다(세션 쿠키를 다시 읽지 않게).
 */
export async function requireMember(sb?: ServerClient): Promise<SessionAccount | null> {
  const mode = getServerConfig().mode;
  if (mode === "demo") return null;
  const acc = await accountOf(sb ?? (await createSupabaseServerClient()));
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
  let signedIn = false;
  let plan: Plan | null = null;
  if (mode === "live") {
    const sb = await createSupabaseServerClient();
    const acc = await accountOf(sb);
    if (acc) {
      signedIn = true;
      plan = await planOf(sb, acc.id);
    }
  }
  const access = subscriberAccess({ mode, signedIn, plan });
  if (!access.ok) throw new ApiError(access.status, access.code, access.message);
}
