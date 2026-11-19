import { handler, ok, personalRepoOf } from "@/lib/api/http";
import { getServerConfig } from "@/lib/config";
import { accountOf, userOf } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 로그인 상태와 관심 국가·종목. 로그인 전·승인 대기·시연 모드는 user: null. 세션 확인(Auth)은 한 번만 */
export const GET = handler(async () => {
  if (getServerConfig().mode === "demo") return ok({ user: null, watchlist: null }, {}, { personal: true });
  const sb = await createSupabaseServerClient();
  const acc = await accountOf(sb);
  const user = await userOf(sb, acc);
  const watchlist = user && acc ? await personalRepoOf(sb, acc).listWatchlist() : null;
  return ok({ user, watchlist }, {}, { personal: true });
});
