import { handler, ok, personalRepo } from "@/lib/api/http";
import { getServerConfig } from "@/lib/config";
import { sessionUser } from "@/lib/auth/server";

/** 로그인 상태와 관심 국가·종목. 로그인 전·시연 모드는 user: null */
export const GET = handler(async () => {
  if (getServerConfig().mode === "demo") return ok({ user: null, watchlist: null }, {}, { personal: true });
  const user = await sessionUser();
  const watchlist = user ? await (await personalRepo()).listWatchlist() : null;
  return ok({ user, watchlist }, {}, { personal: true });
});
