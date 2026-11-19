import { ApiError, handler, jsonBody, ok, personalRepoOf } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode, userOf } from "@/lib/auth/server";
import { loginEmail, validateLogin } from "@/lib/auth/rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 로그인 { username, password }. 틀린 경우 아이디·비밀번호 중 무엇이 틀렸는지 알려주지 않는다.
 * 비밀번호가 맞아도 관리자 승인 전이면 세션을 지우고 403 PENDING_APPROVAL (2026-11-18 회원제).
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const v = validateLogin(await jsonBody(req));
  const wrong = new ApiError(401, "INVALID_CREDENTIALS", "아이디 또는 비밀번호가 맞지 않습니다.");
  if (!v.ok) throw wrong;
  const sb = await createSupabaseServerClient();
  const { error } = await sb.auth.signInWithPassword({ email: loginEmail(v.value.username), password: v.value.password });
  if (error) {
    if (error.status === 429) throw new ApiError(429, "TOO_MANY_ATTEMPTS", "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", true);
    throw wrong;
  }
  const acc = await accountOf(sb);
  if (!acc || acc.status !== "approved") {
    await sb.auth.signOut({ scope: "local" });
    throw new ApiError(403, "PENDING_APPROVAL", "관리자 승인 대기 중입니다. 승인되면 로그인할 수 있습니다.");
  }
  // 방금 확인한 세션을 그대로 쓴다 (Auth를 다시 부르지 않음)
  const [user, watchlist] = await Promise.all([userOf(sb, acc), personalRepoOf(sb, acc).listWatchlist()]);
  return ok({ user, watchlist }, {}, { personal: true });
});
