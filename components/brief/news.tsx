"use client";
// 새 디자인의 뉴스 조각: 짧은 기사 목록(홈 왼쪽·국가 카드), 분야 칩, 지구본 아래 이슈 띠.
// 데이터는 기존 /api/news (live: 수집·분석된 실제 기사, demo: 비어 있음 → "준비 중").
import Link from "next/link";
import { useState } from "react";
import { ANALYSIS_FILTERS, CATEGORIES, type AnalysisFilter, type ArticleCard, type Category } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/client/format";
import { useApp } from "../providers/AppProvider";
import { categoryLabel, Meta } from "../shared/ui";
import { Pending } from "./market";

export function useNews(params: { country?: string | null; category?: Category | null; limit?: number } | null) {
  const qs = new URLSearchParams({ limit: String(params?.limit ?? 8) });
  if (params?.country) qs.set("country", params.country);
  if (params?.category) qs.set("category", params.category);
  const { state, reload } = useApi<ArticleCard[]>(params ? `/api/news?${qs}` : null);
  return {
    items: state.status === "ok" ? state.data.data : null,
    error: state.status === "error" ? state.error : null,
    reload,
  };
}

export const articleTitle = (a: ArticleCard, lang: "ko" | "en") => a.translated_title[lang] ?? a.title;

/** 분야 칩 (전체 + 분야). 누르면 목록을 그 분야로 거른다 */
export function CategoryChips({
  value,
  onChange,
  label,
  size = "sm",
}: {
  value: Category | null;
  onChange(c: Category | null): void;
  label?: string;
  /** lg: 뉴스 화면 — 누르기 쉽게 크게, 좁은 화면은 한 줄로 옆으로 밀어 본다 */
  size?: "sm" | "lg";
}) {
  const { t, lang } = useApp();
  const lg = size === "lg";
  return (
    <div
      role="group"
      aria-label={label ?? t("뉴스 분야", "News categories")}
      className={lg ? "-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible" : "flex flex-wrap gap-1.5"}
    >
      {[null, ...CATEGORIES].map((c) => (
        <button
          key={c ?? "all"}
          type="button"
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={`shrink-0 rounded-full font-semibold transition-colors ${lg ? "px-5 py-2.5 text-sm sm:text-base" : "px-3 py-1 text-xs"} ${value === c ? "bg-accent text-white" : "bg-soft text-ink-2 hover:bg-accent-soft"}`}
        >
          {c ? categoryLabel(c, lang) : t("전체", "All")}
        </button>
      ))}
    </div>
  );
}

/** AI 분석 상태 칩 (전체 · 분석 완료 · 분석 대기, 2026-11-30) — 뉴스 화면에서 분야 칩 아래. 실패·중지 기사는 "전체"에서만 */
export function AnalysisChips({ value, onChange }: { value: AnalysisFilter | null; onChange(v: AnalysisFilter | null): void }) {
  const { t } = useApp();
  const label: Record<AnalysisFilter, string> = { ready: t("분석 완료", "Analyzed"), pending: t("분석 대기", "Analysis pending") };
  return (
    <div role="group" aria-label={t("AI 분석 상태", "AI analysis status")} className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
      <span className="shrink-0 pr-1 text-sm font-bold text-muted">{t("AI 분석", "AI analysis")}</span>
      {[null, ...ANALYSIS_FILTERS].map((v) => (
        <button
          key={v ?? "all"}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-semibold transition-colors sm:text-base ${value === v ? "bg-accent text-white" : "bg-soft text-ink-2 hover:bg-accent-soft"}`}
        >
          {v ? label[v] : t("전체", "All")}
        </button>
      ))}
    </div>
  );
}

/** 짧은 기사 목록: 제목 · 출처 · 시각 (발행 시각이 없으면 수집 시각이라고 밝힌다) */
export function NewsMiniList({ items, empty }: { items: ArticleCard[]; empty: string }) {
  const { t, lang } = useApp();
  if (!items.length) return <Pending title={t("뉴스 준비 중", "News coming soon")}>{empty}</Pending>;
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id}>
          <Link href={`/news/${encodeURIComponent(a.id)}`} className="-mx-2 block rounded-xl px-2 py-2.5 hover:bg-soft">
            <p className="line-clamp-2 text-sm font-bold leading-snug">{articleTitle(a, lang)}</p>
            <Meta
              nowrap
              className="mt-1 text-xs text-muted"
              items={[
                a.is_synthetic ? t("예시 기사", "Sample article") : a.source,
                a.published_at
                  ? relativeTime(a.published_at, lang)
                  : t(`수집 ${relativeTime(a.first_seen_at, lang)}`, `Collected ${relativeTime(a.first_seen_at, lang)}`),
                a.category && categoryLabel(a.category, lang),
              ]}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function NewsListState({ items, error, onRetry, empty }: { items: ArticleCard[] | null; error: { message: string; retryable: boolean } | null; onRetry(): void; empty: string }) {
  const { t, errorText } = useApp();
  if (error)
    return (
      <div className="rounded-xl bg-bad-soft p-3 text-sm text-bad">
        {t(`뉴스를 불러오지 못했습니다: ${error.message}`, `Couldn't load news. ${errorText(error, error.message, "Please try again.")}`)}
        {error.retryable && (
          <button onClick={onRetry} className="ml-2 font-bold underline">
            {t("다시 시도", "Try again")}
          </button>
        )}
      </div>
    );
  if (!items)
    return (
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-12 rounded-xl" />
        ))}
      </div>
    );
  return <NewsMiniList items={items} empty={empty} />;
}

/** 지구본 아래 "글로벌 이슈" 띠: 최신 기사를 ‹ › 로 넘겨 본다 */
export function IssueTicker({ items }: { items: ArticleCard[] | null }) {
  const { t, lang } = useApp();
  const [i, setI] = useState(0);
  const n = items?.length ?? 0;
  const cur = n ? items![i % n] : null;
  const step = (d: number) => setI((v) => (n ? (v + d + n) % n : 0));
  return (
    <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl bg-space/65 px-3 py-2.5 text-sm text-white ring-1 ring-white/15 backdrop-blur-md sm:inset-x-16">
      <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent">
        <svg viewBox="0 0 24 24" className="ml-0.5 h-3 w-3" fill="currentColor">
          <path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5Z" />
        </svg>
      </span>
      <span className="shrink-0 font-bold">{t("글로벌 이슈", "Global issues")}</span>
      {cur ? (
        <Link href={`/news/${encodeURIComponent(cur.id)}`} className="min-w-0 flex-1 truncate text-white/80 hover:text-white hover:underline">
          {cur.is_synthetic && <span className="mr-1.5 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold">{t("예시", "Sample")}</span>}
          {articleTitle(cur, lang)}
        </Link>
      ) : (
        <span className="min-w-0 flex-1 truncate text-white/70">{items ? t("준비 중입니다", "Coming soon") : t("불러오는 중…", "Loading…")}</span>
      )}
      {n > 1 && (
        <span className="hidden shrink-0 items-center gap-1 text-xs text-white/60 sm:flex">
          <button onClick={() => step(-1)} aria-label={t("이전 이슈", "Previous issue")} className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15">
            ‹
          </button>
          {(i % n) + 1} / {n}
          <button onClick={() => step(1)} aria-label={t("다음 이슈", "Next issue")} className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/15">
            ›
          </button>
        </span>
      )}
    </div>
  );
}
