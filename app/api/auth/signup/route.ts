import { ApiError, handler, jsonBody, ok } from "@/lib/api/http";
import { assertSameOriginJson, requireLiveMode } from "@/lib/auth/server";
import { loginEmail, parseSchoolDomains, validateSignup } from "@/lib/auth/rules";
import { POLICY_VERSION } from "@/lib/legal/policy";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 회원가입 신청 { username, password, schoolEmail, fullName, studentId, 필수 동의 3개, agreeOptional, birthDate?, gender? }.
 * 계정은 **승인 대기**로 만들고 로그인시키지 않는다 — 관리자가 승인해야 로그인할 수 있다 (2026-11-18 회원제).
 * 계정은 service role로 만든다(내부 주소라 확인 메일을 보내지 않음). 가입 정보는 user_metadata → 트리거 → profiles.
 * 상태·역할은 요청에서 받지 않는다(DB 기본값: pending·member). 동의 기록은 사용자가 고칠 수 없는 app_metadata에.
 */
export const POST = handler(async (req: Request) => {
  requireLiveMode();
  assertSameOriginJson(req);
  const v = validateSignup(await jsonBody(req), { schoolDomains: parseSchoolDomains(process.env.NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS) });
  if (!v.ok) throw new ApiError(v.code ? 503 : 400, v.code ?? "INVALID_INPUT", v.message);
  const { username, password, schoolEmail, fullName, studentId, birthDate, gender, agreeOptional } = v.value;

  const admin = createSupabaseAdminClient();
  // 학교 이메일·학번은 한 계정에 하나 (DB unique). 먼저 확인해 알아볼 수 있는 안내를 준다
  for (const [col, value, message] of [
    ["school_email", schoolEmail, "이미 가입 신청한 학교 이메일입니다."],
    ["student_id", studentId, "이미 가입 신청한 학번입니다."],
  ] as const) {
    const dup = await admin.from("profiles").select("user_id").eq(col, value).limit(1);
    if (dup.error) {
      console.error("[signup] duplicate check", dup.error.message);
      throw new ApiError(502, "SIGNUP_FAILED", "가입하지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
    }
    if (dup.data.length) throw new ApiError(409, "ALREADY_REGISTERED", message);
  }

  const { error } = await admin.auth.admin.createUser({
    email: loginEmail(username),
    password,
    email_confirm: true,
    user_metadata: {
      username,
      school_email: schoolEmail,
      full_name: fullName,
      student_id: studentId,
      ...(birthDate && { birth_date: birthDate }),
      ...(gender && { gender }),
    },
    app_metadata: { consents: { terms: POLICY_VERSION, privacy: POLICY_VERSION, over14: true, optional: agreeOptional, agreed_at: new Date().toISOString() } },
  });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) throw new ApiError(409, "USERNAME_TAKEN", "이미 사용 중인 아이디입니다.");
    console.error("[signup]", error.message);
    throw new ApiError(502, "SIGNUP_FAILED", "가입하지 못했습니다. 잠시 후 다시 시도해 주세요.", true);
  }
  return ok({ pending: true }, {}, { status: 201, personal: true });
});
