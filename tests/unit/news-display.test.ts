import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AnalyzeResponse } from "@/lib/contracts/ai";
import type { ArticleCard, ArticleDetail } from "@/lib/contracts/domain";
import { memberDetail, withoutTranslatedText } from "@/lib/news/display";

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

const long = "가".repeat(130);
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

describe("memberDetail (회원 전용 기사 화면 — 2026-11-18 회원제)", () => {
  // 기사는 승인된 회원(수업 관계자)에게만 내보낸다: 본문(피드 요약문)·언론사 이미지는 보여 주고, 본문 번역은 만들지도 보여 주지도 않는다
  it("본문·이미지·근거 인용은 그대로, 번역은 제목만", () => {
    const d = memberDetail(detail);
    expect(d.text).toBe(detail.text);
    expect(d.image_url).toBe(detail.image_url);
    expect(d.analysis?.translations.en).toEqual({ title: "Chip exports rise", text: null, scope: "title" });
    expect(d.analysis?.matches[0].evidence[0].quote).toBe(long);
    expect(d.analysis?.summaries).toEqual(detail.analysis?.summaries);
  });

  it("원본 객체를 바꾸지 않는다", () => {
    memberDetail(detail);
    expect(detail.analysis?.translations.en?.text).not.toBeNull();
  });

  it("분석이 없는 기사도 처리", () => {
    expect(memberDetail({ ...detail, analysis: null })).toMatchObject({ text: detail.text, analysis: null });
  });
});
