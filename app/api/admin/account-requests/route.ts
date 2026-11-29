import { handler, ok } from "@/lib/api/http";
import { toRequestRow } from "@/lib/auth/account-request";
import { listRequests, openRequestCount, purgeOldRequests } from "@/lib/auth/account-requests-store";
import { listAllUsers, toAdminRow } from "@/lib/auth/admin-users";
import { requireAdmin } from "@/lib/auth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * 관리자: 아이디·비밀번호 찾기 요청 목록 (처리 중 전부 + 최근 처리, 최근 순). 요청마다 지금 계정 목록과 대조한 결과를 붙인다.
 * `?count=1`: 처리할 요청 수만 { open } — 메뉴 배지용 (계정 목록을 읽지 않는다). 개인정보라 개인 응답(no-store).
 */
export const GET = handler(async (req: Request) => {
  await requireAdmin();
  const admin = createSupabaseAdminClient();
  if (new URL(req.url).searchParams.get("count")) return ok({ open: await openRequestCount(admin) }, {}, { personal: true });
  await purgeOldRequests(admin);
  const [rows, users] = await Promise.all([listRequests(admin), listAllUsers(admin)]);
  const accounts = users.map((u) => toAdminRow(u));
  return ok(
    rows.map((r) => toRequestRow(r, accounts)),
    {},
    { personal: true },
  );
});
