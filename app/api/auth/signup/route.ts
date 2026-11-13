import { ApiError, handler, jsonBody, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode, sessionUser } from "@/lib/auth/server";
import { loginEmail, validateSignup } from "@/lib/auth/rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * 회원가입 { username, password, birthDate, gender }.
 * 계정은 service role로 만든다(내부 주소라 확인 메일을 보내지 않음). 가입 정보는 user_metadata → 트리거 → profiles.
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const v = validateSignup(await jsonBody(req));
  if (!v.ok) throw new ApiError(400, "INVALID_INPUT", v.message);
  const { username, password, birthDate, gender } = v.value;

  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.createUser({
    email: loginEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username, birth_date: birthDate, gender },
  });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) throw new ApiError(409, "USERNAME_TAKEN", "이미 사용 중인 아이디입니다.");
    console.error("[signup]", error.message);
    throw new ApiError(502, "SIGNUP_FAILED", "가입하지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }

  // 가입 직후 바로 로그인 (세션 쿠키 설정)
  const sb = await createSupabaseServerClient();
  const signIn = await sb.auth.signInWithPassword({ email: loginEmail(username), password });
  if (signIn.error) throw new ApiError(502, "LOGIN_FAILED", "가입은 됐지만 로그인하지 못했습니다. 로그인 화면에서 다시 시도해 주세요.", true);
  return ok({ user: await sessionUser(), watchlist: await (await personalRepo()).listWatchlist() }, {}, { status: 201, personal: true });
});
