// 가입 신청 남용 막기 (2026-11-26). 두 겹:
//  1) IP별 창 제한 — 서버 메모리라 서버마다 따로 센다(같은 IP가 짧은 시간에 반복하는 것을 막는 용도)
//  2) 전체 한도 — 로그인 계정 목록(Supabase Auth, 모든 서버 공통)으로 센다: 최근 1시간 신청 수·쌓인 승인 대기 수.
//     스크립트로 여러 IP에서 신청해도 승인 대기 계정이 끝없이 늘지 않는다(가입 때 읽는 계정 목록도 커지지 않음).
import { memberStatusOf } from "./member";

export const SIGNUP_LIMITS = {
  /** 같은 IP: 15분에 5번 */
  perIp: 5,
  ipWindowMs: 15 * 60_000,
  /** 전체: 최근 1시간 신청 30건 */
  perHour: 30,
  /** 전체: 승인 대기 200개 (수업 인원보다 넉넉히) — 넘으면 관리자가 정리할 때까지 받지 않는다 */
  maxPending: 200,
} as const;

/**
 * 로그인 시도 제한 (2026-11-29 코드 검토). 없을 때는 아무 아이디로 계속 보내면 Supabase가 우리 서버 IP의 로그인을 막아
 * 모든 회원이 로그인하지 못했다. 서버 메모리라 서버마다 따로 센다 — 계정별 3회 잠금(DB, 모든 서버 공통)이 최종 방어선.
 */
export const LOGIN_LIMITS = {
  /** 같은 IP: 10분에 20번 (여러 사람이 같은 학교 네트워크를 써도 넉넉하게) */
  perIp: 20,
  /** 같은 아이디: 10분에 10번 (여러 IP에서 한 아이디를 노리는 것) */
  perUsername: 10,
  windowMs: 10 * 60_000,
} as const;

export interface RateLimiter {
  /** 한 번 시도. 막히면 ok:false와 다시 시도할 수 있을 때까지의 초 */
  hit(key: string, now?: number): { ok: boolean; retryAfterSec: number };
  size(): number;
}

export function createRateLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
      }
      recent.push(now);
      hits.delete(key); // 다시 넣어 가장 최근으로 (오래된 것부터 지우기 위해)
      hits.set(key, recent);
      while (hits.size > maxKeys) hits.delete(hits.keys().next().value!);
      return { ok: true, retryAfterSec: 0 };
    },
    size: () => hits.size,
  };
}

/** 요청한 곳의 IP. Vercel은 x-forwarded-for 첫 주소에 실제 접속 주소를 넣는다 */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip")?.trim() || "unknown";
}

type AuthUser = { app_metadata?: Record<string, unknown> | null; created_at?: string | null };

/** 전체 가입 신청 한도를 넘었으면 다시 시도할 때까지의 초, 아니면 null */
export function signupFlood(users: AuthUser[], now = Date.now()): { retryAfterSec: number } | null {
  const pending = users.filter((u) => memberStatusOf(u) === "pending");
  if (pending.length >= SIGNUP_LIMITS.maxPending) return { retryAfterSec: 3600 };
  const times = pending
    .map((u) => Date.parse(u.created_at ?? ""))
    .filter((t) => Number.isFinite(t) && now - t < 3600_000)
    .sort((a, b) => a - b);
  if (times.length >= SIGNUP_LIMITS.perHour) return { retryAfterSec: Math.max(60, Math.ceil((times[0] + 3600_000 - now) / 1000)) };
  return null;
}
