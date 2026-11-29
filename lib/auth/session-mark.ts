// 로그인 유지 기간 (2026-11-27).
// Supabase 기본 설정은 사실상 무기한 로그인이다(쿠키 약 400일, 갱신 토큰 만료 없음 — 시간 제한은 유료 요금제 기능).
// 그래서 우리 서버가 "마지막 사용 시각"을 서명된 쿠키(gb_session)에 두고, 오래 안 쓰면 proxy.ts가 로그아웃시킨다.
// - 기본: 12시간 안 쓰면 로그아웃 + 쿠키는 브라우저를 닫으면 사라짐(→ 다음 요청에서 로그아웃)
// - '로그인 상태 유지': 30일 안 쓰면 로그아웃
// - 관리자: 유지를 골라도 8시간, 브라우저를 닫으면 로그아웃
// 쿠키 값은 서버 비밀값으로 서명한다 — 고쳐 쓰면(사용 시각을 늘리면) 무효가 되어 로그아웃된다.
// Web Crypto만 쓴다 (proxy·API 라우트·테스트 어디서나 같게).

export const SESSION_COOKIE = "gb_session";
/** 오래 안 써서 로그아웃했다는 안내 (화면이 한 번 읽고 지운다 — 비밀 아님) */
export const SESSION_NOTICE_COOKIE = "gb_session_notice";

export const IDLE_LIMIT_SEC = { normal: 12 * 3600, remember: 30 * 86400, admin: 8 * 3600 } as const;
/** 사용 시각을 고치는 간격 (요청마다 쿠키를 다시 쓰지 않게) */
export const TOUCH_EVERY_SEC = 300;
/** 이만큼보다 미래 시각이면 조작·시계 오류로 본다 */
const FUTURE_SKEW_SEC = 300;

export interface SessionMark {
  /** 로그인할 때 '로그인 상태 유지'를 골랐는지 */
  remember: boolean;
  /** 관리자 계정 (로그인할 때 서버가 정함) */
  admin: boolean;
  /** 마지막 사용 시각 (초) */
  seen: number;
}

export function idleLimitSec(m: Pick<SessionMark, "remember" | "admin">): number {
  if (m.admin) return IDLE_LIMIT_SEC.admin;
  return m.remember ? IDLE_LIMIT_SEC.remember : IDLE_LIMIT_SEC.normal;
}

/** 쿠키 수명(초). undefined = 브라우저를 닫으면 사라지는 쿠키 */
export const markMaxAgeSec = (m: Pick<SessionMark, "remember" | "admin">): number | undefined =>
  m.remember && !m.admin ? IDLE_LIMIT_SEC.remember : undefined;

export type SessionVerdict = "ok" | "touch" | "expired";

/** 표시가 없거나(이 규칙 이전 로그인·브라우저를 닫아 지워짐·조작) 한도를 넘으면 로그아웃 */
export function sessionVerdict(m: SessionMark | null, nowSec: number): SessionVerdict {
  if (!m) return "expired";
  const idle = nowSec - m.seen;
  if (idle < -FUTURE_SKEW_SEC || idle > idleLimitSec(m)) return "expired";
  return idle >= TOUCH_EVERY_SEC ? "touch" : "ok";
}

/**
 * 이 요청이 "사람이 쓴 것"인지 (사용 시각을 고칠지). 2026-11-29 코드 검토: 화면이 뒤에서 1분마다 알림을 확인하고
 * 지진·비행기를 새로 받을 때마다 사용 시각이 고쳐져, 켜 둔 채 떠나면 "오래 안 쓰면 로그아웃"이 끝내 일어나지 않았다.
 * - 쓰기(POST·PATCH·DELETE…): 저장·로그인 같은 사람의 동작
 * - 주소를 열거나 새로 고침(Sec-Fetch-Mode: navigate), 화면 안 이동(RSC 요청, 미리 받기 제외)
 * - Sec-Fetch-Mode가 없는 오래된 브라우저·도구: 예전처럼 사용으로 본다
 * 뒤에서 보내는 조회(fetch GET)는 세지 않는다. 로그아웃(한도 초과) 검사는 모든 요청에서 그대로 한다.
 */
export function countsAsActivity(method: string, headers: Pick<Headers, "get">): boolean {
  if (method !== "GET" && method !== "HEAD") return true;
  const mode = headers.get("sec-fetch-mode");
  if (!mode || mode === "navigate") return true;
  return headers.get("rsc") !== null && headers.get("next-router-prefetch") === null;
}

export const cookieOptions = (m: Pick<SessionMark, "remember" | "admin">) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: markMaxAgeSec(m),
});

// ── 서명 (HMAC-SHA256) ──
const LABEL = "globebrief-session-v1.";
const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const hmacKey = (secret: string) => crypto.subtle.importKey("raw", enc.encode(LABEL + secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function writeMark(m: SessionMark, secret: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ r: m.remember ? 1 : 0, a: m.admin ? 1 : 0, s: Math.floor(m.seen) })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** 서명이 맞는 값만 읽는다. 아니면 null (→ 로그아웃) */
export async function readMark(value: string | undefined, secret: string): Promise<SessionMark | null> {
  if (!value) return null;
  const [payload, sig, extra] = value.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const o = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { r?: unknown; a?: unknown; s?: unknown };
    if (typeof o.s !== "number" || !Number.isFinite(o.s)) return null;
    return { remember: o.r === 1, admin: o.a === 1, seen: o.s };
  } catch {
    return null;
  }
}

/** 서명 비밀값: 서버 전용 Supabase 서비스 키에서 (따로 환경 변수를 늘리지 않음). 키를 바꾸면 모두 다시 로그인 */
export const sessionSecret = () => process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
