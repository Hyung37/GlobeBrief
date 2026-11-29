import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { ACCOUNT_REQUEST_LIMITS, isBotSubmission, matchAccount, validateAccountRequest } from "@/lib/auth/account-request";
import { openRequestCount, purgeOldRequests, saveRequest } from "@/lib/auth/account-requests-store";
import { listAllUsers, toAdminRow } from "@/lib/auth/admin-users";
import { clientIp, createRateLimiter } from "@/lib/auth/rate-limit";
import { parseSchoolDomains } from "@/lib/auth/rules";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// 같은 IP: 서버 메모리라 서버마다 따로 센다. 전체 한도(처리 중 요청 수)는 DB로 센다
const perIp = createRateLimiter({ limit: ACCOUNT_REQUEST_LIMITS.perIp, windowMs: ACCOUNT_REQUEST_LIMITS.ipWindowMs });
const RECEIVED = { received: true } as const;

/**
 * 아이디·비밀번호 찾기 요청 { kinds: ("username"|"password")[], fullName, studentId, schoolEmail } (2026-11-29, 로그인 없이).
 * 관리자 화면(/admin)에 요청이 쌓이고, 관리자가 가입 정보와 대조해 **가입한 학교 이메일로** 아이디·임시 비밀번호를 알려 준다.
 * 응답은 일치하든 안 하든 항상 { received: true } — 화면으로 남의 아이디·가입 여부를 알아낼 수 없게 (lib/auth/account-request.ts).
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const ip = perIp.hit(clientIp(req));
  if (!ip.ok)
    throw new ApiError(429, "TOO_MANY_REQUESTS", `요청이 너무 많습니다. 약 ${Math.max(1, Math.ceil(ip.retryAfterSec / 60))}분 뒤에 다시 시도해 주세요.`, true);
  const raw = await jsonBody(req);
  const v = validateAccountRequest(raw, { schoolDomains: parseSchoolDomains(process.env.NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS) });
  if (!v.ok) throw v.code ? new ApiError(503, "NOT_CONFIGURED", v.message) : new ApiError(400, "INVALID_INPUT", v.message);
  if (isBotSubmission(raw)) return ok(RECEIVED, {}, { personal: true });

  const admin = createSupabaseAdminClient();
  await purgeOldRequests(admin);
  if ((await openRequestCount(admin)) >= ACCOUNT_REQUEST_LIMITS.maxOpen)
    throw new ApiError(429, "TOO_MANY_REQUESTS", "지금은 요청이 많아 받을 수 없습니다. 잠시 후 다시 시도하거나 수업 담당자에게 직접 문의해 주세요.", true);
  const match = matchAccount((await listAllUsers(admin)).map((u) => toAdminRow(u)), v.value);
  await saveRequest(admin, { ...v.value, userId: match?.user_id ?? null });
  return ok(RECEIVED, {}, { personal: true });
});
