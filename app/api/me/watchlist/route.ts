import { ApiError, badRequest, handler, jsonBody, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";
import { MAX_WATCH, parseWatchTarget, type WatchKind } from "@/lib/watchlist";

/** 내 관심 국가·관심 종목 (live 전용. 시연 모드는 브라우저에만 저장) */
export const GET = handler(async () => ok(await (await personalRepo()).listWatchlist(), {}, { personal: true }));

/** 등록/해제 { kind: "country" | "stock", target, on }. 사용자는 세션에서만 얻는다. */
export const POST = handler(async (req: Request) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const b = (await jsonBody(req)) as { kind?: unknown; target?: unknown; on?: unknown } | null;
  const kind = b?.kind === "country" || b?.kind === "stock" ? (b.kind as WatchKind) : null;
  if (!kind || typeof b?.target !== "string" || typeof b?.on !== "boolean") badRequest("kind(country|stock), target, on을 확인하세요.");
  const target = parseWatchTarget(kind, b.target as string);
  if (!target) badRequest(kind === "country" ? "국가 코드 형식이 아닙니다." : "종목 형식: KOSPI:005930, KOSDAQ:247540, US:AAPL");
  const res = await repo.setWatch(kind, target, b.on as boolean);
  if (!res.ok) throw new ApiError(409, "WATCH_LIMIT", `${kind === "country" ? "관심 국가" : "관심 종목"}는 최대 ${MAX_WATCH[kind]}개까지 등록할 수 있습니다.`);
  return ok(res.watchlist, {}, { personal: true });
});
