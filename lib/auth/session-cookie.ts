import "server-only";
// 로그인 유지 표시(gb_session) 쿠키를 라우트 핸들러에서 쓰고 지운다. 규칙은 session-mark.ts, 검사는 proxy.ts.
import { cookies } from "next/headers";
import { cookieOptions, SESSION_COOKIE, sessionSecret, writeMark } from "./session-mark";

/** 로그인에 성공했을 때: 상태 유지 여부·관리자 여부와 지금 시각을 서명해 둔다 */
export async function issueSessionMark(opts: { remember: boolean; admin: boolean }) {
  const secret = sessionSecret();
  if (!secret) return; // 서비스 키가 없으면 로그인 자체가 안 된다 — proxy도 검사하지 않는다
  const m = { ...opts, seen: Math.floor(Date.now() / 1000) };
  (await cookies()).set(SESSION_COOKIE, await writeMark(m, secret), cookieOptions(m));
}

/** 로그아웃·탈퇴: 표시도 지운다 */
export async function clearSessionMark() {
  (await cookies()).delete(SESSION_COOKIE);
}
