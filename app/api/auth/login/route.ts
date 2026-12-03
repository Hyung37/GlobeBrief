import { ApiError, handler, jsonBody, ok, personalRepoOf } from "@/lib/api/http";
import { accountOf, assertSameOriginJson, requireLiveMode, userOf } from "@/lib/auth/server";
import { loginEmail, validateLogin } from "@/lib/auth/rules";
import { findLoginAccount } from "@/lib/auth/admin-users";
import { LOGIN_MAX_FAILURES, loginLockOf, parseAdminIds, roleOf, withLoginFailure, withLoginReset, wrongPasswordMessage } from "@/lib/auth/member";
import { ADMIN_EMAIL } from "@/lib/legal/policy";
import { clientIp, createRateLimiter, LOGIN_LIMITS } from "@/lib/auth/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { issueSessionMark } from "@/lib/auth/session-cookie";

const locked = () =>
  new ApiError(403, "ACCOUNT_LOCKED", `비밀번호를 ${LOGIN_MAX_FAILURES}번 틀려 계정이 잠겼습니다. 관리자 이메일(${ADMIN_EMAIL})로 연락해 비밀번호 재설정을 요청하세요.`);
const unknownUsername = () => new ApiError(401, "UNKNOWN_USERNAME", "존재하지 않는 아이디입니다. 아이디를 확인해 주세요.");
const wrongPassword = (left: number | null) => new ApiError(401, "WRONG_PASSWORD", wrongPasswordMessage(left));

// 시도 제한 (2026-11-29): 서버 메모리, 서버마다 따로. 계정별 3회 잠금(DB 공통)이 최종 방어선
const perIp = createRateLimiter({ limit: LOGIN_LIMITS.perIp, windowMs: LOGIN_LIMITS.windowMs });
const perUsername = createRateLimiter({ limit: LOGIN_LIMITS.perUsername, windowMs: LOGIN_LIMITS.windowMs });
const tooMany = (sec: number) =>
  new ApiError(429, "TOO_MANY_ATTEMPTS", `로그인 시도가 너무 많습니다. 약 ${Math.max(1, Math.ceil(sec / 60))}분 뒤에 다시 시도해 주세요.`, true);

/**
 * 로그인 { username, password }.
 * 실패 문구 (2026-11-29 결정, 예전엔 무엇이 틀렸는지 알려 주지 않았다): 없는 아이디면 UNKNOWN_USERNAME "존재하지 않는 아이디",
 * 아이디가 있는데 비밀번호가 틀리면 WRONG_PASSWORD "비밀번호가 틀렸습니다 (남은 기회)". 없는 아이디에는 비밀번호를 맞춰 볼 계정이
 * 없어서 "아이디만 틀림"과 "둘 다 틀림"은 구분할 수 없다(같은 문구). 계정 조회 자체가 실패하면 예전 문구(INVALID_CREDENTIALS).
 * 이 구분으로 아이디가 있는지는 알 수 있게 된다 — 계정별 3회 잠금·IP/아이디별 시도 제한은 그대로다.
 * 비밀번호가 맞아도 관리자 승인 전이면 세션을 지우고 403 PENDING_APPROVAL (2026-11-18 회원제).
 * 잠금(2026-11-26): 비밀번호를 3번 틀리면 잠기고(app_metadata, 모든 서버 공통), 잠긴 계정은 비밀번호를 확인하지도 않는다.
 * 관리자가 비밀번호를 재설정하면 풀린다(/api/admin/users/[id] reset_password). 성공하면 틀린 기록을 지운다.
 * 관리자 계정(ADMIN_USER_IDS)은 잠기지 않고 틀린 횟수·아이디별 제한도 없다(2026-12-03). IP별 제한만 받는다.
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
  if (!v.ok) {
    // 형식에 안 맞는 아이디는 있을 수 없는 아이디다
    if (v.field === "username") throw unknownUsername();
    throw new ApiError(400, "INVALID_INPUT", v.message);
  }
  const name = perUsername.hit(v.value.username);
  const admin = createSupabaseAdminClient();
  // undefined = 조회 실패(있는지 모름), null = 없는 아이디
  const target = await findLoginAccount(admin, v.value.username).catch((e: unknown) => {
    console.error("[login] find account", e instanceof Error ? e.message : e);
    return undefined;
  });
  // 관리자 계정(서버 환경 변수 ADMIN_USER_IDS — 사용자가 못 바꿈)은 잠금·틀린 횟수·아이디별 제한을 받지 않는다 (2026-12-03).
  // 관리자 아이디만 알면 누구든 3번 틀려 관리자를 잠글 수 있었고, 잠금을 풀 사람이 관리자뿐이었다.
  // IP별 제한(위)은 그대로 — 마구 보내는 IP만 막고, Supabase가 우리 서버 IP 전체를 막는 것을 막는다. 남는 방어선은 관리자 비밀번호 강도.
  const isAdmin = !!target && roleOf(target.id, parseAdminIds(process.env.ADMIN_USER_IDS)) === "admin";
  if (!name.ok && !isAdmin) throw tooMany(name.retryAfterSec);
  if (target && !isAdmin && loginLockOf(target.app_metadata).locked) throw locked();

  // 비밀번호를 확인하기 전에 DB에서 시도 1번을 원자적으로 쓴다 (동시에 여러 번 보내 잠금을 피하지 못하게).
  // 함수가 없으면(마이그레이션 적용 전) 예전 방식으로 — 그때는 잠금 확인이 위 한 번뿐이다.
  let reserved: number | null = null;
  if (target && !isAdmin) {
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

  // 아이디를 못 찾았어도 로그인은 시도한다 — profiles에 아이디가 없는 예전 계정도 로그인할 수 있게
  const sb = await createSupabaseServerClient();
  const { error } = await sb.auth.signInWithPassword({ email: loginEmail(v.value.username), password: v.value.password });
  if (error) {
    // 비밀번호가 틀린 경우(400)만 센다 — 인증 서비스 장애·제한은 쓴 시도를 되돌린다
    if (error.status !== 400) await refund();
    if (error.status === 429) throw new ApiError(429, "TOO_MANY_ATTEMPTS", "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.", true);
    if (error.status !== 400) throw wrong;
    if (target === null) throw unknownUsername();
    if (target === undefined) throw wrong;
    if (isAdmin) {
      // 세지 않는 대신 기록은 남긴다 (누가 관리자 계정을 노리는지 서버 로그에서 볼 수 있게)
      console.warn("[login] admin wrong password", { ip: clientIp(req) });
      throw wrongPassword(null);
    }
    if (reserved !== null) {
      if (reserved >= LOGIN_MAX_FAILURES) throw locked();
      throw wrongPassword(LOGIN_MAX_FAILURES - reserved);
    }
    // 쓰기 직전에 다시 읽는다 (처음 읽은 값으로 쓰면 그 사이 관리자 승인·재설정을 되돌리고, 동시에 틀린 시도가 한 번으로 합쳐진다)
    const fresh = (await admin.auth.admin.getUserById(target.id)).data.user?.app_metadata ?? target.app_metadata;
    const next = withLoginFailure(fresh, new Date().toISOString());
    const saved = await admin.auth.admin.updateUserById(target.id, { app_metadata: next });
    if (saved.error) {
      console.error("[login] failure count", saved.error.message);
      throw wrongPassword(null);
    }
    if (loginLockOf(next).locked) throw locked();
    throw wrongPassword(LOGIN_MAX_FAILURES - loginLockOf(next).failures);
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
