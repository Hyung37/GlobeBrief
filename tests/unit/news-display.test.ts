import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AnalyzeResponse } from "@/lib/contracts/ai";
import type { ArticleCard, ArticleDetail } from "@/lib/contracts/domain";
import { QUOTE_MAX_CHARS, clipQuote, publicCard, publicDetail, withoutTranslatedText } from "@/lib/news/display";

const root = path.resolve(import.meta.dirname, "../..");

// 언론사 기사의 저작권: 공개 화면·API에는 제목·원문 링크·짧은 인용·AI가 쓴 요약만 내보낸다.
// 피드 요약문(본문)·번역 본문·언론사 이미지는 내보내지 않는다. 시연용 가상 기사(직접 쓴 글)는 그대로.

const card: ArticleCard = {
  id: "a1",
  url: "https://example.com/news/1",
  source: "연합뉴스",
  source_country: "KR",
  original_language: "ko",
  category: "economy",
  title: "반도체 수출 증가",
  translated_title: { en: "Chip exports rise" },
  summary: { ko: "수출이 늘었다" },
  links: [],
  image_url: "https://img.example.com/1.jpg",
  published_at: "2026-11-18T00:00:00Z",
  first_seen_at: "2026-11-18T00:01:00Z",
  analysis_basis: "excerpt",
  analysis_status: "ready",
  countries: [],
  is_synthetic: false,
};

const long = "가".repeat(QUOTE_MAX_CHARS + 30);
const ev = (quote: string) => ({ id: "e1", field: "text" as const, start: 0, end: [...quote].length, quote });

const detail: ArticleDetail = {
  ...card,
  text: "언론사 피드 요약문 전체…",
  instrument_ids: [],
  analysis: {
    id: "r1",
    model: "m",
    prompt_version: "p",
    analyzed_at: "2026-11-18T00:02:00Z",
    analyzed_range: { field: "text", start: 0, end: 10, truncated: false },
    summaries: { ko: { title: "요약 제목", key_points: ["AI가 쓴 요약"] } },
    translations: { en: { title: "Chip exports rise", text: "Full translated excerpt…", scope: "excerpt" } },
    entities: [{ entity: { id: "x", type: "company", name: { ko: "x", en: "x" }, country_code: null, aliases: [], followable: true }, role: "subject", evidence: [ev(long)] }],
    countries: [{ code: "KR", role: "occurrence", evidence: [ev("짧은 인용")] }],
    matches: [
      {
        entity: { id: "x", type: "company", name: { ko: "x", en: "x" }, country_code: null, aliases: [], followable: true },
        type: "direct",
        relevance: "high",
        importance: "normal",
        explanation: { ko: "설명", en: "why" },
        evidence: [ev(long)],
        relations: [],
        uncertainty: null,
      },
    ],
    cluster_id: null,
  },
};

describe("withoutTranslatedText (AI 결과 저장 전 — 번역 본문은 저장하지 않는다)", () => {
  const res = {
    model: "m",
    translations: [
      { language: "en", title: "Chip exports rise", text: "Full translated excerpt…", scope: "excerpt", omitted: false },
      { language: "ko", title: "제목만", text: null, scope: "title", omitted: false },
    ],
    summaries: [{ language: "ko", title: "요약", key_points: ["AI가 쓴 요약"] }],
  } as unknown as AnalyzeResponse;

  it("번역은 제목만 남기고 본문은 null, 범위는 title", () => {
    const out = withoutTranslatedText(res);
    expect(out.translations).toEqual([
      { language: "en", title: "Chip exports rise", text: null, scope: "title", omitted: false },
      { language: "ko", title: "제목만", text: null, scope: "title", omitted: false },
    ]);
    expect(out.summaries).toEqual(res.summaries); // 요약(AI가 쓴 글)은 그대로
  });

  it("원본 객체를 바꾸지 않는다 (검증은 원본으로 이미 끝남)", () => {
    withoutTranslatedText(res);
    expect(res.translations[0].text).toBe("Full translated excerpt…");
  });

  it("파이프라인은 걸러낸 결과만 저장한다 (result_json·translated_excerpt)", () => {
    const src = readFileSync(path.join(root, "scripts/run-pipeline.ts"), "utf8");
    expect(src).toMatch(/withoutTranslatedText\(res\)/);
    expect(src).not.toMatch(/result_json: res\b/);
    expect(src).not.toMatch(/translated_excerpt: t\?\.text/);
  });

  it("AI에도 제목만 번역하라고 요청한다 — 파이프라인과 AI 서비스의 프롬프트 버전이 같다 (다르면 모든 분석이 422)", () => {
    const ts = /const PROMPT_VERSION = "([^"]+)"/.exec(readFileSync(path.join(root, "scripts/run-pipeline.ts"), "utf8"))![1];
    const py = /^PROMPT_VERSION = "([^"]+)"/m.exec(readFileSync(path.join(root, "services/ai/app/schemas.py"), "utf8"))![1];
    expect(ts).toBe(py);
    expect(ts).toBe("article-v2");
    const prompt = readFileSync(path.join(root, "services/ai/prompts/article_v2.md"), "utf8");
    expect(prompt).toContain("Translate the title only");
    expect(readFileSync(path.join(root, "services/ai/app/analyzer.py"), "utf8")).toContain('"article_v2.md"');
  });

  it("DB도 번역 본문을 받지 않고, 이미 저장된 것은 지운다 (마이그레이션)", () => {
    const sql = readFileSync(path.join(root, "supabase/migrations/20261118130000_drop_translated_text.sql"), "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();
    const clean = sql.indexOf("update public.analysis_runs");
    const check = sql.indexOf("add constraint analysis_runs_no_translated_text");
    expect(clean).toBeGreaterThanOrEqual(0);
    expect(sql.indexOf("update public.article_localizations set translated_excerpt = null")).toBeGreaterThanOrEqual(0);
    expect(check).toBeGreaterThan(clean); // 지운 다음에 제약
    expect(sql).toMatch(/add constraint article_localizations_no_translated_excerpt check \(translated_excerpt is null\)/);
  });
});

describe("clipQuote (짧은 인용만)", () => {
  it("짧으면 그대로, 길면 글자 수(code point) 기준으로 자르고 …", () => {
    expect(clipQuote("짧은 인용")).toBe("짧은 인용");
    const c = clipQuote(long);
    expect([...c].length).toBe(QUOTE_MAX_CHARS + 1);
    expect(c.endsWith("…")).toBe(true);
    // 이모지(서로게이트 쌍)를 반으로 자르지 않는다
    expect(clipQuote("😀".repeat(QUOTE_MAX_CHARS + 5))).toBe("😀".repeat(QUOTE_MAX_CHARS) + "…");
  });
});

describe("publicCard / publicDetail (실제 언론사 기사)", () => {
  it("카드: 언론사 이미지를 쓰지 않는다 (제목·링크·AI 요약 한 줄은 유지)", () => {
    const c = publicCard(card);
    expect(c.image_url).toBeNull();
    expect(c.title).toBe(card.title);
    expect(c.url).toBe(card.url);
    expect(c.summary).toEqual(card.summary);
  });

  it("상세: 본문·번역 본문을 내보내지 않고 번역은 제목만, 근거 인용은 짧게", () => {
    const d = publicDetail(detail);
    expect(d.text).toBeNull();
    expect(d.image_url).toBeNull();
    expect(d.analysis?.translations.en).toEqual({ title: "Chip exports rise", text: null, scope: "title" });
    expect(d.analysis?.summaries).toEqual(detail.analysis?.summaries);
    expect([...d.analysis!.matches[0].evidence[0].quote].length).toBeLessThanOrEqual(QUOTE_MAX_CHARS + 1);
    expect([...d.analysis!.entities[0].evidence[0].quote].length).toBeLessThanOrEqual(QUOTE_MAX_CHARS + 1);
    expect(d.analysis?.countries[0].evidence[0].quote).toBe("짧은 인용");
    // 인용 위치(오프셋)는 원래 값 그대로 — 원문에서 찾을 수 있게
    expect(d.analysis!.matches[0].evidence[0].end).toBe(detail.analysis!.matches[0].evidence[0].end);
  });

  it("원본 객체를 바꾸지 않는다", () => {
    publicDetail(detail);
    expect(detail.text).not.toBeNull();
    expect(detail.analysis?.translations.en?.text).not.toBeNull();
  });

  it("분석이 없는 기사도 처리", () => {
    expect(publicDetail({ ...detail, analysis: null })).toMatchObject({ text: null, analysis: null });
  });

  it("시연용 가상 기사(직접 쓴 글)는 그대로 둔다", () => {
    const synthetic = { ...detail, is_synthetic: true };
    expect(publicDetail(synthetic)).toBe(synthetic);
    expect(publicCard({ ...card, is_synthetic: true }).image_url).toBe(card.image_url);
  });
});
