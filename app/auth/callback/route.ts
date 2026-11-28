import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { accountOf } from "@/lib/auth/server";
import { issueSessionMark } from "@/lib/auth/session-cookie";

/** Email-confirmation / magic-link callback (live mode). Never publicly cached. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const dest = new URL("/", req.nextUrl.origin); // 로그인 후에는 누구든 메인 화면 (2026-11-28)
  if (code) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) dest.pathname = "/login";
    else {
      // 이메일 확인 등으로 세션이 생겼으면 로그인 유지 표시도 (상태 유지는 고르지 않은 것으로 — 12시간)
      const acc = await accountOf(sb);
      if (acc?.status === "approved") await issueSessionMark({ remember: false, admin: acc.role === "admin" });
      else {
        // 승인 전 계정은 로그인과 같게 세션을 남기지 않는다
        await sb.auth.signOut({ scope: "local" }).catch(() => {});
        dest.pathname = "/login";
      }
    }
  }
  const res = NextResponse.redirect(dest);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
