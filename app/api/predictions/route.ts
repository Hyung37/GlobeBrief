import type { NextRequest } from "next/server";
import { badRequest, handler, ok, publicRepo } from "@/lib/api/http";
import { kstDate } from "@/lib/auth/rules";

/**
 * 장 전 AI 예측 (2026-12-01, 회원 전용 — publicRepo가 세션을 확인: 비회원 401·승인 대기 403, DB도 is_member()로 막는다).
 * `?days=1~60` (기본 21): 그 기간 안의 대상 날짜. 장 시작 전에 저장된 예측만 온다. 개인 응답이라 저장하지 않는다.
 */
export const GET = handler(async (req: NextRequest) => {
  const raw = req.nextUrl.searchParams.get("days");
  const days = raw == null ? 21 : Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > 60) badRequest("days는 1~60입니다.");
  const since = kstDate(new Date(Date.now() - days * 86_400_000));
  const repo = await publicRepo();
  return ok(await repo.listPredictions({ since }), {}, { personal: true });
});
