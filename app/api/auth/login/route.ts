import { ApiError, handler, jsonBody, ok, personalRepoOf } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode, userOf } from "@/lib/auth/server";
import { loginEmail, validateLogin } from "@/lib/auth/rules";
import { findLoginAccount } from "@/lib/auth/admin-users";
import { LOGIN_MAX_FAILURES, loginLockOf, withLoginFailure, withLoginReset } from "@/lib/auth/member";
import { clientIp, createRateLimiter, LOGIN_LIMITS } from "@/lib/auth/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { issueSessionMark } from "@/lib/auth/session-cookie";

const locked = () =>
  new ApiError(403, "ACCOUNT_LOCKED", `비밀번호를 ${LOGIN_MAX_FAILURES}번 틀려 계정이 잠겼습니다. 관리자에게 문의해 비밀번호를 재설정하세요.`);

// 시도 제한 (2026-11-29): 서버 메모리, 서버마다 따로. 계정별 3회 잠금(DB 공통)이 최종 방어선
const perIp = createRateLimiter({ limit: LOGIN_LIMITS.perIp, windowMs: LOGIN_LIMITS.windowMs });
const perUsername = createRateLimiter({ limit: LOGIN_LIMITS.perUsername, windowMs: LOGIN_LIMITS.windowMs });
const tooMany = (sec: number) =>
  new ApiError(429, "TOO_MANY_ATTEMPTS", `로그인 시도가 너무 많습니다. 약 ${Math.max(1, Math.ceil(sec / 60))}분 뒤에 다시 시도해 주세요.`, true);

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
  const ip = perIp.hit(clientIp(req));
  if (!ip.ok) throw tooMany(ip.retryAfterSec);
  const body = await jsonBody(req);
  const v = validateLogin(body);
  const remember = (body as { remember?: unknown } | null)?.remember === true;
  const wrong = new ApiError(401, "INVALID_CREDENTIALS", "아이디 또는 비밀번호가 맞지 않습니다.");
  if (!v.ok) throw wrong;
  const name = perUsername.hit(v.value.username);
  if (!name.ok) throw tooMany(name.retryAfterSec);
  const admin = createSupabaseAdminClient();
  const target = await findLoginAccount(admin, v.value.username);
  if (target && loginLockOf(target.app_metadata).locked) throw locked();

  // 비밀번호를 확인하기 전에 DB에서 시도 1번을 원자적으로 쓴다 (동시에 여러 번 보내 잠금을 피하지 못하게).
  // 함수가 없으면(마이그레이션 적용 전) 예전 방식으로 — 그때는 잠금 확인이 위 한 번뿐이다.
  let reserved: number | null = null;
  if (target) {
    const r = await admin.rpc("reserve_login_attempt", { p_user: target.id, p_max: LOGIN_MAX_FAILURES });
    if (r.error) console.error("[login] reserve attempt", r.error.message);
    else if (typeof r.data === "number") {
      if (r.data < 0) throw locked();
      reserved = r.data;
    }
  }
  const refund = async () => {
    if (target && reserved !== null) {
      const r = await admin.rpc("refund_login_attempt", { p_user: target.id, p_max: LOGIN_MAX_FAILURES });
      if (r.error) console.error("[login] refund attempt", r.error.message);
    }
  };

  const sb = await createSupabaseServerClient();
  const { error } = await sb.auth.signInWithPassword({ email: loginEmail(v.value.username), password: v.value.password });
  if (error) {
    // 비밀번호가 틀린 경우(400)만 센다 — 인증 서비스 장애·제한은 쓴 시도를 되돌린다
    if (error.status !== 400) await refund();
    if (error.status === 429) throw new ApiError(429, "TOO_MANY_ATTEMPTS", "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", true);
    if (target && error.status === 400 && reserved !== null) {
      if (reserved >= LOGIN_MAX_FAILURES) throw locked();
    } else if (target && error.status === 400) {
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
  if (target && acc?.id === target.id && (reserved !== null || loginLockOf(target.app_metadata).failures > 0)) {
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
