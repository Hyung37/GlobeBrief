import "server-only";
// 로그인 API 공통: 모드 확인, 같은 출처 JSON 검사, 세션 사용자 정보.
import { ApiError } from "../api/http";
import { getServerConfig } from "../config";
import { createSupabaseServerClient } from "../supabase/server";
import { ageOn, usernameFromEmail, type Gender, type PublicUser } from "./rules";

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

/** 세션의 사용자(검증된 getUser) + 가입 정보. 로그인 안 했으면 null */
export async function sessionUser(): Promise<PublicUser | null> {
  const sb = await createSupabaseServerClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return null;
  const { data: p } = await sb.from("profiles").select("username,birth_date,gender").eq("user_id", data.user.id).maybeSingle();
  const birthDate = (p?.birth_date as string | null) ?? null;
  return {
    username: (p?.username as string | null) ?? usernameFromEmail(data.user.email) ?? data.user.email ?? "user",
    birthDate,
    gender: (p?.gender as Gender | null) ?? null,
    age: birthDate ? ageOn(birthDate) : null,
  };
}
