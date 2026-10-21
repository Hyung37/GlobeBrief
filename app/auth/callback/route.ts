import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Email-confirmation / magic-link callback (live mode). Never publicly cached. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const dest = new URL("/feed", req.nextUrl.origin);
  if (code) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) dest.pathname = "/login";
  }
  const res = NextResponse.redirect(dest);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
