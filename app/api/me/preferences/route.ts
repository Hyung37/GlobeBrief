import { badRequest, handler, jsonBody, ok, personalRepo } from "@/lib/api/http";
import { assertSameOriginJson } from "@/lib/auth/server";
import { PatchPreferencesBody } from "@/lib/contracts/domain";

export const GET = handler(async () => ok(await (await personalRepo()).getPreferences(), {}, { personal: true }));

export const PATCH = handler(async (req: Request) => {
  assertSameOriginJson(req);
  const repo = await personalRepo();
  const body = PatchPreferencesBody.safeParse(await jsonBody(req));
  if (!body.success) badRequest("display_language(ko|en)와 timezone만 변경할 수 있습니다.");
  if (body.data.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: body.data.timezone });
    } catch {
      badRequest("알 수 없는 시간대입니다.");
    }
  }
  return ok(await repo.updatePreferences(body.data), {}, { personal: true });
});
