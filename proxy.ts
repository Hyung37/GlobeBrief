import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, countsAsActivity, readMark, SESSION_COOKIE, SESSION_NOTICE_COOKIE, sessionSecret, sessionVerdict, writeMark } from "@/lib/auth/session-mark";

/** 세션 갱신(Supabase getUser)이 필요한 개인 화면·API — 그 밖의 요청은 로그인 유지 기간만 본다(네트워크 호출 없음) */
const REFRESH_PATHS = ["/api/me", "/api/admin", "/admin", "/feed", "/interests", "/notifications", "/settings", "/login", "/auth"];
const needsRefresh = (path: string) => REFRESH_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
const isAuthCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

/**
 * live 모드에서:
 * 1) 로그인 유지 기간 (2026-11-27, lib/auth/session-mark.ts): Supabase 세션 쿠키가 있는데 서명된 사용 표시(gb_session)가
 *    없거나 오래 안 썼으면 → Supabase 세션을 끊고(갱신 토큰 무효화) 쿠키를 지운다. 쓰고 있으면 사용 시각을 몇 분마다 고친다.
 * 2) 개인 화면·API에서는 Supabase 세션 쿠키를 새로 고친다.
 * 시연 모드는 그대로 통과.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (process.env.DATA_MODE?.trim() !== "live" || !url || !key) return NextResponse.next();

  const path = request.nextUrl.pathname;
  const secret = sessionSecret();
  const hasSession = request.cookies.getAll().some((c) => isAuthCookie(c.name));
  const now = Math.floor(Date.now() / 1000);
  const mark = hasSession && secret ? await readMark(request.cookies.get(SESSION_COOKIE)?.value, secret) : null;
  const verdict = hasSession && secret ? sessionVerdict(mark, now) : null;
  if (!hasSession && !needsRefresh(path)) return NextResponse.next();

  let response = NextResponse.next({ request });
  // Supabase 클라이언트는 로그아웃·세션 갱신 때만 만든다: 만들기만 해도 쿠키를 비동기로 고쳐 쓰며 응답을 바꿀 수 있다
  const supabase = () =>
    createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });

  if (verdict === "expired") {
    // 오래 안 씀(또는 표시 없음) → 로그아웃. Supabase 쪽 세션도 끊어 열린 다른 탭이 몰래 다시 갱신하지 못하게 한다
    const names = request.cookies.getAll().map((c) => c.name).filter(isAuthCookie);
    try {
      await supabase().auth.signOut({ scope: "local" });
    } catch (e) {
      console.error("[proxy] idle sign-out", e instanceof Error ? e.message : e);
    }
    // 끊기에 실패했어도 이 요청부터는 로그인 전 상태로: 뒤 화면·API에 세션 쿠키를 넘기지 않고, 브라우저에서도 지운다
    for (const n of names) request.cookies.delete(n);
    request.cookies.delete(SESSION_COOKIE);
    response = NextResponse.next({ request });
    for (const n of names) response.cookies.set(n, "", { maxAge: 0, path: "/" });
    response.cookies.set(SESSION_COOKIE, "", { maxAge: 0, path: "/" });
    // 화면이 "오래 사용하지 않아 로그아웃했습니다"를 한 번 보여 준다 (비밀 아님, 2분)
    if (mark) response.cookies.set(SESSION_NOTICE_COOKIE, "idle", { maxAge: 120, path: "/", sameSite: "lax" });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  if (needsRefresh(path)) {
    await supabase().auth.getUser();
    response.headers.set("Cache-Control", "private, no-store");
  }
  // 사용 시각은 사람이 한 일만 고친다 — 화면이 뒤에서 보내는 조회(알림 확인·레이어 갱신)는 세지 않는다
  if (verdict === "touch" && mark && secret && countsAsActivity(request.method, request.headers)) {
    const next = { ...mark, seen: now };
    const value = await writeMark(next, secret); // 먼저 만든 뒤 (기다리는 사이 응답이 바뀌어도) 마지막 응답에 붙인다
    response.cookies.set(SESSION_COOKIE, value, cookieOptions(next));
  }
  return response;
}

export const config = {
  // 모든 화면·API (정적 파일·이미지·지구본 자료 제외) — 로그인 유지 기간은 어디서나 같게 지킨다
  matcher: ["/((?!_next/static|_next/image|favicon.ico|textures/|flags/|data/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|json|glb)$).*)"],
};
