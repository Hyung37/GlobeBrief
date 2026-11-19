import "server-only";
import { NextResponse } from "next/server";
import { ConfigError, getServerConfig, type DataMode } from "../config";
import { PAGE_DEFAULT, PAGE_MAX } from "../contracts/domain";
import { demoRepository } from "../repositories/demo";
import { supabasePersonalRepository, supabasePublicRepository } from "../repositories/supabase";
import type { PersonalRepository, PublicRepository } from "../repositories/types";
import { createSupabaseServerClient } from "../supabase/server";
import { requireMember, type ServerClient, type SessionAccount } from "../auth/server";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
  }
}

function currentMode(): DataMode {
  try {
    return getServerConfig().mode;
  } catch {
    return process.env.DATA_MODE === "live" ? "live" : "demo";
  }
}

export function ok<T>(
  data: T,
  meta: { next_cursor?: string | null; last_ingested_at?: string | null } = {},
  init: { status?: number; personal?: boolean; shared?: boolean } = {},
) {
  const res = NextResponse.json(
    {
      data,
      meta: {
        mode: currentMode(),
        next_cursor: meta.next_cursor ?? null,
        last_ingested_at: meta.last_ingested_at ?? null,
        request_id: crypto.randomUUID(),
      },
    },
    { status: init.status ?? 200 },
  );
  // 개인 응답은 저장하지 않는다. live의 나머지는 회원 전용이라(2026-11-18 회원제) 공용 캐시(CDN)에 남지 않게 private —
  // 회원이 받은 응답이 비회원에게 나가면 안 된다. 누구나 보는 자료(지진·위성, shared)와 시연 모드만 공용 캐시를 허용한다.
  const shared = init.shared || currentMode() === "demo";
  res.headers.set("Cache-Control", init.personal ? "private, no-store" : shared ? "public, max-age=30, stale-while-revalidate=60" : "private, max-age=30");
  return res;
}

function errorResponse(e: ApiError) {
  const res = NextResponse.json(
    {
      error: { code: e.code, message: e.message, retryable: e.retryable },
      meta: { request_id: crypto.randomUUID(), mode: currentMode() },
    },
    { status: e.status },
  );
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/** Wraps a handler: maps ApiError/ConfigError/unknown errors to the TRD §9 error envelope. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      if (e instanceof ConfigError) return errorResponse(new ApiError(503, "CONFIG_ERROR", e.message));
      if (e instanceof Error && e.message === "INVALID_CURSOR") return errorResponse(new ApiError(400, "INVALID_CURSOR", "잘못된 cursor입니다."));
      console.error("[api]", e instanceof Error ? e.message : e);
      return errorResponse(new ApiError(500, "INTERNAL", "서버 오류가 발생했습니다.", true));
    }
  };
}

/** Live: 뉴스·기사·시장 자료는 승인된 회원만 (2026-11-18 회원제 — DB의 RLS도 같은 경계). Demo: 잠그지 않음 */
export async function publicRepo(): Promise<PublicRepository> {
  const cfg = getServerConfig();
  if (cfg.mode === "demo") return demoRepository;
  const sb = await createSupabaseServerClient();
  await requireMember(sb);
  return supabasePublicRepository(sb);
}

/**
 * Live: repository bound to the verified session user, or 401.
 * Demo: personal data lives only in the browser (TRD §4.1), so the server refuses.
 */
export async function personalRepo(): Promise<PersonalRepository> {
  const cfg = getServerConfig();
  if (cfg.mode === "demo") {
    throw new ApiError(409, "DEMO_MODE", "시연 모드에서는 개인 데이터가 브라우저에만 저장됩니다.");
  }
  // 승인된 회원만 (승인 대기 세션은 401·403) — 사용자 ID는 세션에서만
  const sb = await createSupabaseServerClient();
  const acc = await requireMember(sb);
  return supabasePersonalRepository(sb, acc!.id);
}

/** 이미 확인한 승인 회원(세션 계정)의 개인 저장소 — 로그인·내 정보 응답에서 세션을 다시 확인하지 않게 */
export function personalRepoOf(sb: ServerClient, acc: SessionAccount): PersonalRepository {
  return supabasePersonalRepository(sb, acc.id);
}

export function pageLimit(v: string | null): number {
  if (v == null) return PAGE_DEFAULT;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new ApiError(400, "INVALID_LIMIT", "limit은 1 이상의 정수여야 합니다.");
  return Math.min(n, PAGE_MAX);
}

export async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "JSON 본문이 필요합니다.");
  }
}

export function badRequest(detail: string): never {
  throw new ApiError(400, "INVALID_INPUT", detail);
}

export function notFound(what = "항목"): never {
  throw new ApiError(404, "NOT_FOUND", `${what}을(를) 찾을 수 없습니다.`);
}
