import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { loginEmail, parseSchoolDomains, validateSignup } from "@/lib/auth/rules";
import { listAllUsers } from "@/lib/auth/admin-users";
import { memberInfoOf } from "@/lib/auth/member";
import { clientIp, createRateLimiter, SIGNUP_LIMITS, signupFlood } from "@/lib/auth/rate-limit";
import { POLICY_VERSION } from "@/lib/legal/policy";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 회원가입 신청 { username, password, schoolEmail, fullName, studentId, 필수 동의 3개, agreeOptional, birthDate?, gender? }.
 * 계정은 **승인 대기**로 만들고 로그인시키지 않는다 — 관리자가 승인해야 로그인할 수 있다 (2026-11-18 회원제).
 * 계정은 service role로 만든다(내부 주소라 확인 메일을 보내지 않음). 아이디·생년월일·성별은 user_metadata → 트리거 → profiles.
 * 승인 상태(pending)·학교 이메일·이름·학번·동의 기록은 사용자가 고칠 수 없는 app_metadata에 (SQL 없이 동작 — lib/auth/member.ts).
 * 상태·역할은 요청에서 받지 않는다.
 * 남용 막기(2026-11-26): 같은 IP 15분 5번(서버마다) + 전체 1시간 30건·승인 대기 200개(계정 목록 기준, 모든 서버 공통).
 */
const perIp = createRateLimiter({ limit: SIGNUP_LIMITS.perIp, windowMs: SIGNUP_LIMITS.ipWindowMs });
const tooMany = (sec: number) =>
  new ApiError(429, "TOO_MANY_SIGNUPS", `가입 신청이 너무 많습니다. 약 ${Math.ceil(sec / 60)}분 뒤에 다시 시도해 주세요.`, true);

export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const ip = perIp.hit(clientIp(req));
  if (!ip.ok) throw tooMany(ip.retryAfterSec);
  const v = validateSignup(await jsonBody(req), { schoolDomains: parseSchoolDomains(process.env.NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS) });
  if (!v.ok) throw new ApiError(v.code ? 503 : 400, v.code ?? "INVALID_INPUT", v.message);
  const { username, password, schoolEmail, fullName, studentId, birthDate, gender, agreeOptional } = v.value;

  const admin = createSupabaseAdminClient();
  const users = await listAllUsers(admin);
  const flood = signupFlood(users);
  if (flood) throw tooMany(flood.retryAfterSec);
  // 학교 이메일·학번은 한 계정에 하나 — 로그인 계정 목록(app_metadata.member)에서 확인
  for (const u of users) {
    const info = memberInfoOf(u.app_metadata);
    if (info.schoolEmail === schoolEmail) throw new ApiError(409, "ALREADY_REGISTERED", "이미 가입 신청한 학교 이메일입니다.");
    if (info.studentId === studentId) throw new ApiError(409, "ALREADY_REGISTERED", "이미 가입 신청한 학번입니다.");
  }

  const { error } = await admin.auth.admin.createUser({
    email: loginEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username, ...(birthDate && { birth_date: birthDate }), ...(gender && { gender }) },
    app_metadata: {
      member_status: "pending",
      member: { school_email: schoolEmail, full_name: fullName, student_id: studentId },
      consents: { terms: POLICY_VERSION, privacy: POLICY_VERSION, over14: true, optional: agreeOptional, agreed_at: new Date().toISOString() },
    },
  });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) throw new ApiError(409, "USERNAME_TAKEN", "이미 사용 중인 아이디입니다.");
    console.error("[signup]", error.message);
    throw new ApiError(502, "SIGNUP_FAILED", "가입하지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
  return ok({ pending: true }, {}, { status: 201, personal: true });
});
