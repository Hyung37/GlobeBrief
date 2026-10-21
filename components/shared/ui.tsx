"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import type { AnalysisBasis, Lang, MatchType, Relevance } from "@/lib/contracts/ai";
import type { AnalysisStatus, ArticleCard, Category } from "@/lib/contracts/domain";
import { LANG_LABEL, relativeTime } from "@/lib/client/format";
import { Thumbnail } from "./Thumbnail";

export type StateKind = "loading" | "empty" | "unsupported" | "delayed" | "pending" | "error";

const STATE_STYLE: Record<Exclude<StateKind, "loading">, { icon: string; cls: string }> = {
  empty: { icon: "○", cls: "bg-soft text-ink-2" },
  unsupported: { icon: "⊘", cls: "bg-soft text-ink-2" },
  delayed: { icon: "⏱", cls: "bg-warn-soft text-warn" },
  pending: { icon: "…", cls: "bg-accent-soft text-accent" },
  error: { icon: "!", cls: "bg-bad-soft text-bad" },
};

/** One component per PRD FR-12 state so each is visually distinct. */
export function StateBox({ kind, title, children, onRetry }: { kind: StateKind; title: string; children?: ReactNode; onRetry?: () => void }) {
  if (kind === "loading") {
    return (
      <div role="status" aria-label={title} className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4">
            <div className="skeleton hidden aspect-[16/7] w-44 shrink-0 rounded-lg sm:block" />
            <div className="flex-1 space-y-2 py-1">
              <div className="skeleton h-4 w-2/3 rounded" />
              <div className="skeleton h-3 w-full rounded" />
              <div className="skeleton h-3 w-1/3 rounded" />
            </div>
          </div>
        ))}
        <span className="sr-only">{title}</span>
      </div>
    );
  }
  const s = STATE_STYLE[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${s.cls}`}>
      <p className="font-semibold">
        <span aria-hidden className="mr-2">{s.icon}</span>
        {title}
      </p>
      {children && <div className="mt-1 text-muted">{children}</div>}
      {onRetry && (
        <button onClick={onRetry} className="mt-3 rounded-lg border border-line bg-white px-3 py-1 text-ink hover:bg-soft">
          다시 시도
        </button>
      )}
    </div>
  );
}

export function Chip({ children, tone = "blue" }: { children: ReactNode; tone?: "blue" | "indigo" | "gray" | "warn" | "bad" }) {
  const cls = {
    blue: "bg-accent-soft text-accent",
    indigo: "bg-accent-2-soft text-accent-2",
    gray: "bg-soft text-ink-2 ring-1 ring-line",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

/** Back-compat alias used by older call sites. */
export function Pill({ children }: { children: ReactNode; cls?: string }) {
  return <Chip tone="gray">{children}</Chip>;
}

export const MATCH_LABEL: Record<MatchType, string> = { direct: "직접 관련", indirect: "간접 관련", insufficient: "근거 부족", none: "무관" };

export function MatchBadge({ type, relevance }: { type: MatchType; relevance?: Relevance }) {
  // Neutral blues on purpose: relevance is link clarity, not a risk or price signal (TRD §10.3).
  const tone = type === "direct" ? "blue" : type === "indirect" ? "indigo" : "gray";
  return (
    <Chip tone={tone}>
      {MATCH_LABEL[type]}
      {relevance === "medium" && (type === "direct" || type === "indirect") && " · 관련 가능성"}
    </Chip>
  );
}

const STATUS_LABEL: Record<AnalysisStatus, string> = { ready: "분석 완료", pending: "분석 대기", failed: "분석 실패", disabled: "분석 중지" };

export function AnalysisBadge({ status }: { status: AnalysisStatus }) {
  if (status === "ready") return null;
  return <Chip tone={status === "pending" ? "blue" : status === "failed" ? "bad" : "gray"}>{STATUS_LABEL[status]}</Chip>;
}

export const BASIS_LABEL: Record<AnalysisBasis, string> = {
  full_text: "본문 기반 분석",
  excerpt: "제공된 발췌 기반 분석",
  title_only: "제목만 기반 분석",
};

export function BasisBadge({ basis }: { basis: AnalysisBasis }) {
  return <Chip tone={basis === "title_only" ? "warn" : "gray"}>{BASIS_LABEL[basis]}</Chip>;
}

export function SyntheticBadge() {
  return <Chip tone="gray">예시 데이터</Chip>;
}

export const CATEGORY_LABEL: Record<Category, string> = { economy: "경제", politics: "국제·정치", technology: "산업·기술", society: "사회" };

export function displayTitle(a: ArticleCard, lang: Lang): { text: string; translated: boolean } {
  if (a.original_language === lang) return { text: a.title, translated: false };
  const t = a.translated_title[lang];
  return t ? { text: t, translated: true } : { text: a.title, translated: false };
}

function ActionLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  const cls = "inline-flex items-center gap-0.5 whitespace-nowrap font-semibold text-accent hover:underline";
  const body = (
    <>
      {children}
      <span aria-hidden className="text-base leading-none">›</span>
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {body}
    </Link>
  );
}

/**
 * News row (design 2026-10-14): thumbnail · title · one-line AI summary · chips · actions.
 * `followed` = entity ids the viewer follows; matching links become the highlighted chips.
 */
export function ArticleRow({
  a,
  lang,
  followed,
  extra,
  thumb = true,
}: {
  a: ArticleCard;
  lang: Lang;
  followed?: Set<string>;
  extra?: ReactNode;
  thumb?: boolean;
}) {
  const title = displayTitle(a, lang);
  const href = `/news/${encodeURIComponent(a.id)}`;
  const mine = followed ? a.links.filter((l) => followed.has(l.entity.id)) : [];
  const other = a.links.filter((l) => l.entity.type !== "country" && !mine.includes(l)).slice(0, 1);
  const canTranslate = a.original_language !== lang && !!a.translated_title[lang];

  const primary = mine.length
    ? { href: `${href}#why`, label: "연결 이유 보기" }
    : canTranslate
      ? { href: `${href}?view=${lang}`, label: "번역 보기" }
      : a.analysis_status === "ready"
        ? { href: `${href}#summary`, label: "AI 요약" }
        : null;

  const teaser =
    a.analysis_status === "pending"
      ? "AI 분석 대기 중 — 요약과 관련 대상은 분석이 끝나면 표시됩니다."
      : a.analysis_status === "failed"
        ? "분석 결과가 검증을 통과하지 못해 요약을 표시하지 않습니다. 원문을 확인하세요."
        : a.analysis_status === "disabled"
          ? "AI 분석이 일시 중지되었습니다. 원문 정보만 제공합니다."
          : (a.summary[lang] ?? a.summary[a.original_language] ?? null);

  return (
    // Container queries: rows adapt to the panel/dock they sit in, not the viewport.
    <div className="@container">
    <article className={`grid gap-x-5 gap-y-3 ${thumb ? "grid-cols-[88px_1fr] @md:grid-cols-[176px_1fr] @3xl:grid-cols-[236px_1fr_auto]" : "grid-cols-1"} items-center`}>
      {thumb && (
        <Link href={href} tabIndex={-1} aria-hidden className="self-start @md:self-center">
          <Thumbnail a={a} />
        </Link>
      )}
      <div className="min-w-0">
        <h3 className="text-base font-bold leading-snug @md:text-lg">
          <Link href={href} className="hover:text-accent">
            {title.text}
          </Link>
        </h3>
        {teaser && <p className="mt-1 line-clamp-2 text-sm text-ink-2">{teaser}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {mine.slice(0, 2).map((l) => (
            <span key={l.entity.id} className="contents">
              <Chip>{l.entity.name[lang]}</Chip>
              <Chip tone={l.type === "indirect" ? "indigo" : "blue"}>{MATCH_LABEL[l.type]}</Chip>
            </span>
          ))}
          {!mine.length && a.category && <Chip>{CATEGORY_LABEL[a.category]}</Chip>}
          {!mine.length && other.map((l) => <Chip key={l.entity.id} tone="gray">{l.entity.name[lang]}</Chip>)}
          <AnalysisBadge status={a.analysis_status} />
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {a.source} · {a.published_at ? relativeTime(a.published_at, lang) : `수집 ${relativeTime(a.first_seen_at, lang)} (발행 시각 미상)`} · 원문{" "}
          {LANG_LABEL[a.original_language]}
          {title.translated && " · AI 번역 제목"}
        </p>
        {extra}
      </div>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${thumb ? "col-span-2 @3xl:col-span-1 @3xl:justify-end" : ""}`}>
        <span className="text-muted">{a.is_synthetic ? "예시 기사" : a.source}</span>
        <span aria-hidden className="text-line">|</span>
        {primary && <ActionLink href={primary.href}>{primary.label}</ActionLink>}
        <ActionLink href={a.url} external>
          원문 보기
        </ActionLink>
      </div>
    </article>
    </div>
  );
}
