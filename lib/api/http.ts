import "server-only";
import { NextResponse } from "next/server";
import { ConfigError, getServerConfig, type DataMode } from "../config";
import { PAGE_DEFAULT, PAGE_MAX } from "../contracts/domain";
import { demoRepository } from "../repositories/demo";
import { supabasePersonalRepository, supabasePublicRepository } from "../repositories/supabase";
import type { PersonalRepository, PublicRepository } from "../repositories/types";
import { createSupabaseServerClient, getSessionUserId } from "../supabase/server";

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
  init: { status?: number; personal?: boolean } = {},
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
  // Personal responses must never be shared; public ones are short-lived and vary by query string.
  res.headers.set("Cache-Control", init.personal ? "private, no-store" : "public, max-age=30, stale-while-revalidate=60");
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

export async function publicRepo(): Promise<PublicRepository> {
  const cfg = getServerConfig();
  if (cfg.mode === "demo") return demoRepository;
  return supabasePublicRepository(await createSupabaseServerClient());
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
  const userId = await getSessionUserId();
  if (!userId) throw new ApiError(401, "UNAUTHENTICATED", "로그인이 필요합니다.");
  return supabasePersonalRepository(await createSupabaseServerClient(), userId);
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
