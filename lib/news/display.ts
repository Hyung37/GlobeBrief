// 언론사 기사의 공개 범위 (저작권). 공개 화면·API에는 제목·원문 링크·짧은 인용(근거)·AI가 쓴 요약만 내보낸다.
// 피드 요약문(본문)·번역 본문·언론사 이미지는 저장·분석에만 쓰고 내보내지 않는다.
// 시연용 가상 기사(is_synthetic, 직접 쓴 글)는 그대로 둔다.
import type { AnalyzeResponse, Evidence } from "../contracts/ai";
import type { ArticleCard, ArticleDetail } from "../contracts/domain";

/** 근거 인용 최대 글자 수(code point). 넘으면 잘라서 "…" */
export const QUOTE_MAX_CHARS = 100;

export function clipQuote(quote: string, max = QUOTE_MAX_CHARS): string {
  const cps = [...quote];
  return cps.length <= max ? quote : `${cps.slice(0, max).join("")}…`;
}

/**
 * AI 결과를 저장하기 전에: 번역은 제목만 남기고 본문 번역(기사의 2차적 저작물)은 버린다.
 * 검증(lib/pipeline/validate.ts)은 원본으로 먼저 하고, DB(analysis_runs.result_json·article_localizations)에는 이 결과만 넣는다.
 */
export function withoutTranslatedText<T extends Pick<AnalyzeResponse, "translations">>(res: T): T {
  return { ...res, translations: res.translations.map((t) => ({ ...t, text: null, scope: "title" as const })) };
}

const clipEvidence =(list: Evidence[]): Evidence[] => list.map((e) => ({ ...e, quote: clipQuote(e.quote) }));

export function publicCard<T extends ArticleCard>(c: T): T {
  return c.is_synthetic ? c : { ...c, image_url: null };
}

export function publicDetail(d: ArticleDetail): ArticleDetail {
  if (d.is_synthetic) return d;
  const an = d.analysis;
  return {
    ...publicCard(d),
    text: null,
    analysis: an && {
      ...an,
      translations: Object.fromEntries(Object.entries(an.translations).map(([l, t]) => [l, t && { title: t.title, text: null, scope: "title" as const }])),
      entities: an.entities.map((e) => ({ ...e, evidence: clipEvidence(e.evidence) })),
      countries: an.countries.map((c) => ({ ...c, evidence: clipEvidence(c.evidence) })),
      matches: an.matches.map((m) => ({ ...m, evidence: clipEvidence(m.evidence) })),
    },
  };
}
