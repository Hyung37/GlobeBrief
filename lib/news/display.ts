// 언론사 기사의 공개 범위 (저작권).
// 2026-11-18 회원제: 기사는 승인된 회원(수업 관계자)에게만 내보낸다(API·RLS가 막음). 회원에게는 본문(피드 요약문)·언론사 이미지를
// 보여 주고, **본문 번역은 만들지도 저장하지도 보여 주지도 않는다**(번역 = 2차적 저작물 — AI는 제목만 번역, prompts/article_v2.md).
import type { AnalyzeResponse } from "../contracts/ai";
import type { ArticleDetail } from "../contracts/domain";

/**
 * AI 결과를 저장하기 전에: 번역은 제목만 남기고 본문 번역은 버린다.
 * 검증(lib/pipeline/validate.ts)은 원본으로 먼저 하고, DB(analysis_runs.result_json·article_localizations)에는 이 결과만 넣는다.
 */
export function withoutTranslatedText<T extends Pick<AnalyzeResponse, "translations">>(res: T): T {
  return { ...res, translations: res.translations.map((t) => ({ ...t, text: null, scope: "title" as const })) };
}

/** 회원에게 내보내는 기사 상세: 본문·이미지는 그대로, 번역은 제목만 (예전에 저장된 번역 본문이 남아 있어도 내보내지 않는다) */
export function memberDetail(d: ArticleDetail): ArticleDetail {
  const an = d.analysis;
  if (!an) return d;
  return {
    ...d,
    analysis: {
      ...an,
      translations: Object.fromEntries(Object.entries(an.translations).map(([l, t]) => [l, t && { title: t.title, text: null, scope: "title" as const }])),
    },
  };
}
