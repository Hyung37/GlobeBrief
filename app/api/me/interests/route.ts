import { ApiError, badRequest, handler, jsonBody, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";
import { CreateInterestBody } from "@/lib/contracts/domain";

export const GET = handler(async () => ok(await (await personalRepo()).listInterests(), {}, { personal: true }));

export const POST = handler(async (req: Request) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const body = CreateInterestBody.safeParse(await jsonBody(req));
  if (!body.success) badRequest("entity_id와 설정 값을 확인하세요.");
  const res = await repo.createInterest(body.data);
  if (!res.ok) {
    if (res.code === "LIMIT_REACHED") throw new ApiError(409, "INTEREST_LIMIT", "관심 대상은 최대 10개까지 등록할 수 있습니다.");
    throw new ApiError(404, "ENTITY_NOT_FOUND", "등록할 수 없는 대상입니다.");
  }
  // Duplicate registration returns the existing item (200) rather than creating a second one.
  return ok(res.interest, {}, { status: res.created ? 201 : 200, personal: true });
});
