import { ApiError, handler, jsonBody, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode, sessionUser } from "@/lib/auth/server";
import { loginEmail, validateLogin } from "@/lib/auth/rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 로그인 { username, password }. 틀린 경우 아이디·비밀번호 중 무엇이 틀렸는지 알려주지 않는다 */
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
  return ok({ user: await sessionUser(), watchlist: await (await personalRepo()).listWatchlist() }, {}, { personal: true });
});
