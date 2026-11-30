import type { NextRequest } from "next/server";
import { CATEGORIES, isAnalysisFilter, type AnalysisFilter, type Category } from "@/lib/contracts/domain";
import { badRequest, handler, ok, pageLimit, publicRepo } from "@/lib/api/http";
import { cleanNewsQuery } from "@/lib/news-search";

export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const country = sp.get("country")?.toUpperCase() || undefined;
  if (country && !/^[A-Z]{2}$/.test(country)) badRequest("country는 ISO alpha-2 코드여야 합니다.");
  const category = sp.get("category") || undefined;
  if (category && !(CATEGORIES as readonly string[]).includes(category)) badRequest("알 수 없는 category입니다.");
  // 검색어(선택): 제목(원문·번역)·본문에 들어 있는 기사만 (2026-11-28)
  const q = cleanNewsQuery(sp.get("q")) ?? undefined;
  // AI 분석 상태(선택): ready = 분석 완료, pending = 분석 대기 (2026-11-30). 없으면 전체
  const analysis = sp.get("analysis") || undefined;
  if (analysis && !isAnalysisFilter(analysis)) badRequest("analysis는 ready 또는 pending입니다.");
  const repo = await publicRepo();
  const [page, status] = await Promise.all([
    repo.listNews({ country, category: category as Category | undefined, q, analysis: analysis as AnalysisFilter | undefined, cursor: sp.get("cursor"), limit: pageLimit(sp.get("limit")) }),
    repo.getStatus(),
  ]);
  return ok(page.items, { next_cursor: page.next_cursor, last_ingested_at: status.last_ingested_at });
});
