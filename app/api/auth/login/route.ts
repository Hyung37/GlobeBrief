import { ApiError, handler, jsonBody, ok, personalRepoOf } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode, userOf } from "@/lib/auth/server";
import { loginEmail, validateLogin } from "@/lib/auth/rules";
import { findLoginAccount } from "@/lib/auth/admin-users";
import { LOGIN_MAX_FAILURES, loginLockOf, withLoginFailure, withLoginReset } from "@/lib/auth/member";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { issueSessionMark } from "@/lib/auth/session-cookie";

const locked = () =>
  new ApiError(403, "ACCOUNT_LOCKED", `비밀번호를 ${LOGIN_MAX_FAILURES}번 틀려 계정이 잠겼습니다. 관리자에게 문의해 비밀번호를 재설정하세요.`);

/**
 * 로그인 { username, password }. 틀린 경우 아이디·비밀번호 중 무엇이 틀렸는지 알려주지 않는다.
 * 비밀번호가 맞아도 관리자 승인 전이면 세션을 지우고 403 PENDING_APPROVAL (2026-11-18 회원제).
 * 잠금(2026-11-26): 비밀번호를 3번 틀리면 잠기고(app_metadata, 모든 서버 공통), 잠긴 계정은 비밀번호를 확인하지도 않는다.
 * 관리자가 비밀번호를 재설정하면 풀린다(/api/admin/users/[id] reset_password). 성공하면 틀린 기록을 지운다.
 * 로그인 유지(2026-11-27): { remember: true }면 30일, 아니면 12시간 안 쓰면 로그아웃(관리자는 늘 8시간) — lib/auth/session-mark.ts
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const body = await jsonBody(req);
  const v = validateLogin(body);
  const remember = (body as { remember?: unknown } | null)?.remember === true;
  const wrong = new ApiError(401, "INVALID_CREDENTIALS", "아이디 또는 비밀번호가 맞지 않습니다.");
  if (!v.ok) throw wrong;
  const admin = createSupabaseAdminClient();
  const target = await findLoginAccount(admin, v.value.username);
  if (target && loginLockOf(target.app_metadata).locked) throw locked();

  const sb = await createSupabaseServerClient();
  const { error } = await sb.auth.signInWithPassword({ email: loginEmail(v.value.username), password: v.value.password });
  if (error) {
    if (error.status === 429) throw new ApiError(429, "TOO_MANY_ATTEMPTS", "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", true);
    // 비밀번호가 틀린 경우(400)만 센다 — 인증 서비스 장애는 세지 않는다
    if (target && error.status === 400) {
      // 쓰기 직전에 다시 읽는다 (처음 읽은 값으로 쓰면 그 사이 관리자 승인·재설정을 되돌리고, 동시에 틀린 시도가 한 번으로 합쳐진다)
      const fresh = (await admin.auth.admin.getUserById(target.id)).data.user?.app_metadata ?? target.app_metadata;
      const next = withLoginFailure(fresh, new Date().toISOString());
      const saved = await admin.auth.admin.updateUserById(target.id, { app_metadata: next });
      if (saved.error) console.error("[login] failure count", saved.error.message);
      else if (loginLockOf(next).locked) throw locked();
    }
    throw wrong;
  }
  const acc = await accountOf(sb);
  if (target && acc?.id === target.id && loginLockOf(target.app_metadata).failures > 0) {
    const fresh = (await admin.auth.admin.getUserById(target.id)).data.user?.app_metadata ?? target.app_metadata;
    const cleared = await admin.auth.admin.updateUserById(target.id, { app_metadata: withLoginReset(fresh) });
    if (cleared.error) console.error("[login] reset count", cleared.error.message);
  }
  if (!acc || acc.status !== "approved") {
    await sb.auth.signOut({ scope: "local" });
    throw new ApiError(403, "PENDING_APPROVAL", "관리자 승인 대기 중입니다. 승인되면 로그인할 수 있습니다.");
  }
  await issueSessionMark({ remember, admin: acc.role === "admin" });
  // 방금 확인한 세션을 그대로 쓴다 (Auth를 다시 부르지 않음)
  const [user, watchlist] = await Promise.all([userOf(sb, acc), personalRepoOf(sb, acc).listWatchlist()]);
  return ok({ user, watchlist }, {}, { personal: true });
});
