import { handler, ok } from "@/lib/api/http";
import { requireMember } from "@/lib/auth/server";
import { getUniverse } from "@/lib/quotes/service";

/** 종목 검색 목록 (검색 자체는 브라우저에서 한다) */
export const GET = handler(async () => {
  await requireMember(); // 회원 전용
  return ok(await getUniverse());
});
