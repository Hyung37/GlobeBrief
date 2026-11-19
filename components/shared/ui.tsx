"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import type { AnalysisBasis, Lang, MatchType, Relevance } from "@/lib/contracts/ai";
import type { AnalysisStatus, ArticleCard, Category } from "@/lib/contracts/domain";
import { relativeTime } from "@/lib/client/format";
import { translator } from "@/lib/i18n";
import { useApp } from "@/components/providers/AppProvider";
import { Thumbnail } from "./Thumbnail";

export type StateKind = "loading" | "empty" | "unsupported" | "delayed" | "pending" | "error";

/** 상태 아이콘 (24px 선 아이콘, 헤더 메뉴 아이콘과 같은 굵기) */
const STATE_ICON: Record<Exclude<StateKind, "loading">, string> = {
  empty: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z",
  unsupported: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM6.5 6.5l11 11",
  delayed: "M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 9v4l2.5 2M10 2h4",
  pending: "M6 12h.01M12 12h.01M18 12h.01",
  error: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v5M12 16h.01",
};

const STATE_STYLE: Record<Exclude<StateKind, "loading">, string> = {
  empty: "bg-soft text-ink-2",
  unsupported: "bg-soft text-ink-2",
  delayed: "bg-warn-soft text-warn",
  pending: "bg-accent-soft text-accent",
  error: "bg-bad-soft text-bad",
};

/**
 * 메타 정보 한 줄. 가운데 점(·)으로 잇지 않고 얇은 세로선으로 나눈다.
 * 비어 있는 항목(null, false, "")은 건너뛴다.
 */
export function Meta({ items, className = "", nowrap = false }: { items: ReactNode[]; className?: string; nowrap?: boolean }) {
  const shown = items.filter((x) => x != null && x !== false && x !== "");
  if (nowrap) {
    return (
      <span className={`flex items-center overflow-hidden whitespace-nowrap ${className}`}>
        {shown.map((x, i) => (
          <span key={i} className={`min-w-0 truncate ${i ? "ml-2 border-l border-line pl-2" : ""}`}>
            {x}
          </span>
        ))}
      </span>
    );
  }
  // 줄바꿈될 때 각 줄 맨 앞 구분선이 남지 않도록: 모든 항목에 왼쪽 선을 긋고,
  // 안쪽 줄을 (바깥 여백 8px + 선 1px + 안쪽 여백 8px)만큼 왼쪽으로 당긴 뒤 바깥에서 잘라낸다.
  return (
    <span className={`block overflow-hidden ${className}`}>
      <span className="-ml-[17px] flex flex-wrap items-center gap-y-0.5">
        {shown.map((x, i) => (
          <span key={i} className="ml-2 border-l border-line pl-2">
            {x}
          </span>
        ))}
      </span>
    </span>
  );
}

/** One component per PRD FR-12 state so each is visually distinct. */
export function StateBox({ kind, title, children, onRetry }: { kind: StateKind; title: string; children?: ReactNode; onRetry?: () => void }) {
  const { t } = useApp();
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
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl p-4 text-sm ${STATE_STYLE[kind]}`}>
      <p className="flex items-center gap-2 font-semibold">
        <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={STATE_ICON[kind]} />
        </svg>
        {title}
      </p>
      {children && <div className="mt-1 text-muted">{children}</div>}
      {onRetry && (
        <button onClick={onRetry} className="mt-3 rounded-lg border border-line bg-white px-3 py-1 text-ink hover:bg-soft">
          {t("다시 시도", "Try again")}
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

// 표시 이름 표: 한국어 표(MATCH_LABEL 등)는 그대로 두고, 표시 언어로 고를 때는 matchLabel(type, lang)처럼 함수를 쓴다.
export const MATCH_LABEL: Record<MatchType, string> = { direct: "직접 관련", indirect: "간접 관련", insufficient: "근거 부족", none: "무관" };
const MATCH_LABEL_EN: Record<MatchType, string> = { direct: "Direct link", indirect: "Indirect link", insufficient: "Weak evidence", none: "Unrelated" };
export const matchLabel = (type: MatchType, lang: Lang) => (lang === "en" ? MATCH_LABEL_EN : MATCH_LABEL)[type];

export function MatchBadge({ type, relevance }: { type: MatchType; relevance?: Relevance }) {
  const { t, lang } = useApp();
  // Neutral blues on purpose: relevance is link clarity, not a risk or price signal (TRD §10.3).
  const tone = type === "direct" ? "blue" : type === "indirect" ? "indigo" : "gray";
  return (
    <Chip tone={tone}>
      {matchLabel(type, lang)}
      {relevance === "medium" && (type === "direct" || type === "indirect") && t(" · 관련 가능성", " · Possibly related")}
    </Chip>
  );
}

const STATUS_LABEL: Record<AnalysisStatus, string> = { ready: "분석 완료", pending: "분석 대기", failed: "분석 실패", disabled: "분석 중지" };
const STATUS_LABEL_EN: Record<AnalysisStatus, string> = { ready: "Analyzed", pending: "Analysis pending", failed: "Analysis failed", disabled: "Analysis paused" };

export function AnalysisBadge({ status }: { status: AnalysisStatus }) {
  const { lang } = useApp();
  if (status === "ready") return null;
  return <Chip tone={status === "pending" ? "blue" : status === "failed" ? "bad" : "gray"}>{(lang === "en" ? STATUS_LABEL_EN : STATUS_LABEL)[status]}</Chip>;
}

export const BASIS_LABEL: Record<AnalysisBasis, string> = {
  full_text: "본문 기반 분석",
  excerpt: "제공된 발췌 기반 분석",
  title_only: "제목만 기반 분석",
};
const BASIS_LABEL_EN: Record<AnalysisBasis, string> = {
  full_text: "Based on full text",
  excerpt: "Based on provided excerpt",
  title_only: "Based on title only",
};
export const basisLabel = (basis: AnalysisBasis, lang: Lang) => (lang === "en" ? BASIS_LABEL_EN : BASIS_LABEL)[basis];

export function BasisBadge({ basis }: { basis: AnalysisBasis }) {
  const { lang } = useApp();
  return <Chip tone={basis === "title_only" ? "warn" : "gray"}>{basisLabel(basis, lang)}</Chip>;
}

export function SyntheticBadge() {
  const { t } = useApp();
  return <Chip tone="gray">{t("예시 데이터", "Sample data")}</Chip>;
}

export const CATEGORY_LABEL: Record<Category, string> = { economy: "경제", politics: "국제·정치", technology: "산업·기술", society: "사회" };
const CATEGORY_LABEL_EN: Record<Category, string> = { economy: "Economy", politics: "World & politics", technology: "Industry & tech", society: "Society" };
export const categoryLabel = (c: Category, lang: Lang) => (lang === "en" ? CATEGORY_LABEL_EN : CATEGORY_LABEL)[c];

export function displayTitle(a: ArticleCard, lang: Lang): { text: string; translated: boolean } {
  if (a.original_language === lang) return { text: a.title, translated: false };
  const t = a.translated_title[lang];
  return t ? { text: t, translated: true } : { text: a.title, translated: false };
}

function ActionLink({ href, children, external }: { href: string; children: ReactNode; external?: boolean }) {
  const cls = "whitespace-nowrap font-semibold text-accent hover:underline";
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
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
  const t = translator(lang);
  const title = displayTitle(a, lang);
  const href = `/news/${encodeURIComponent(a.id)}`;
  const mine = followed ? a.links.filter((l) => followed.has(l.entity.id)) : [];
  const other = a.links.filter((l) => l.entity.type !== "country" && !mine.includes(l)).slice(0, 1);
  const canTranslate = a.original_language !== lang && !!a.translated_title[lang];

  const primary = mine.length
    ? { href: `${href}#why`, label: t("연결 이유 보기", "Why it's linked") }
    : canTranslate
      ? { href: `${href}?view=${lang}`, label: t("번역 보기", "View translation") }
      : a.analysis_status === "ready"
        ? { href: `${href}#summary`, label: t("AI 요약", "AI summary") }
        : null;

  const teaser =
    a.analysis_status === "pending"
      ? t("AI 분석 대기 중입니다. 요약과 관련 대상은 분석이 끝나면 표시됩니다.", "Waiting for AI analysis. The summary and related topics appear once it's done.")
      : a.analysis_status === "failed"
        ? t("분석 결과가 검증을 통과하지 못해 요약을 표시하지 않습니다. 원문을 확인하세요.", "The analysis didn't pass validation, so no summary is shown. Please read the original.")
        : a.analysis_status === "disabled"
          ? t("AI 분석이 일시 중지되었습니다. 원문 정보만 제공합니다.", "AI analysis is paused. Only the original article details are shown.")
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
              <Chip tone={l.type === "indirect" ? "indigo" : "blue"}>{matchLabel(l.type, lang)}</Chip>
            </span>
          ))}
          {!mine.length && a.category && <Chip>{categoryLabel(a.category, lang)}</Chip>}
          {!mine.length && other.map((l) => <Chip key={l.entity.id} tone="gray">{l.entity.name[lang]}</Chip>)}
          <AnalysisBadge status={a.analysis_status} />
          {a.countries.some((c) => c.provisional) && <Chip tone="gray">{t("국가 임시 분류 (검색어 기준)", "Provisional country (by search term)")}</Chip>}
        </div>
        <Meta
          className="mt-1.5 text-xs text-muted"
          items={[
            a.source,
            a.published_at
              ? relativeTime(a.published_at, lang)
              : t(`수집 ${relativeTime(a.first_seen_at, lang)} (발행 시각 미상)`, `Collected ${relativeTime(a.first_seen_at, lang)} (publish time unknown)`),
            a.original_language === "ko" ? t("원문 한국어", "Original in Korean") : t("원문 English", "Original in English"),
            title.translated && t("AI 번역 제목", "AI-translated title"),
          ]}
        />
        {extra}
      </div>
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${thumb ? "col-span-2 @3xl:col-span-1 @3xl:justify-end" : ""}`}>
        <span className="text-muted">{a.is_synthetic ? t("예시 기사", "Sample article") : a.source}</span>
        <span aria-hidden className="text-line">|</span>
        {primary && <ActionLink href={primary.href}>{primary.label}</ActionLink>}
        <ActionLink href={a.url} external>
          {t("원문 보기", "Read original")}
        </ActionLink>
      </div>
    </article>
    </div>
  );
}
