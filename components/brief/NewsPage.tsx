"use client";
// 뉴스: 수집·분석된 기사 전체 목록 (분야 · AI 분석 상태 · 국가로 거르기, 검색, 더 보기)
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createImeEnter } from "@/lib/client/ime-enter";
import { CATEGORIES, isAnalysisFilter, type ArticleCard, type Category } from "@/lib/contracts/domain";
import { cleanNewsQuery, NEWS_QUERY_MAX } from "@/lib/news-search";
import { apiFetch } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { formatDateTime } from "@/lib/client/format";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { ArticleRow, StateBox } from "../shared/ui";
import { AnalysisChips, CategoryChips } from "./news";

export function NewsPage() {
  const { t, lang, timezone, mode, errorText } = useApp();
  const pathname = usePathname();
  const sp = useSearchParams();
  const rawCat = sp.get("category");
  const category = (CATEGORIES as readonly string[]).includes(rawCat ?? "") ? (rawCat as Category) : null;
  // AI 분석 상태 (주소 ?analysis=ready|pending, 2026-11-30) — 없으면 전체
  const rawAnalysis = sp.get("analysis");
  const analysis = isAnalysisFilter(rawAnalysis) ? rawAnalysis : null;
  const rawCountry = sp.get("country")?.toUpperCase() ?? null;
  const country = rawCountry && COUNTRY_BY_CODE.has(rawCountry) ? rawCountry : null;
  // 뉴스 검색어 (주소 ?q=) — 제목(원문·번역)·본문에 들어 있는 기사만
  const query = cleanNewsQuery(sp.get("q"));
  const [draft, setDraft] = useState<{ for: string | null; text: string }>({ for: query, text: query ?? "" });
  const input = draft.for === query ? draft.text : (query ?? ""); // 주소가 바뀌면(뒤로 가기 등) 입력칸도 맞춘다

  const qs = new URLSearchParams({ limit: "20" });
  if (category) qs.set("category", category);
  if (analysis) qs.set("analysis", analysis);
  if (country) qs.set("country", country);
  if (query) qs.set("q", query);
  const url = `/api/news?${qs}`;
  const { state, reload } = useApi<ArticleCard[]>(url);

  // 추가로 불러온 쪽은 그 목록을 만든 조건(url)에 묶어 둔다
  const [more, setMore] = useState<{ url: string; items: ArticleCard[]; next: string | null } | null>(null);
  const first = state.status === "ok" ? state.data : null;
  const extra = more && more.url === url ? more : null;
  const items = first ? [...first.data, ...(extra?.items ?? [])] : [];
  const next = extra ? extra.next : (first?.meta.next_cursor ?? null);
  const loadMore = async () => {
    if (!next) return;
    const q = new URLSearchParams(qs);
    q.set("cursor", next);
    const r = await apiFetch<ArticleCard[]>(`/api/news?${q}`);
    setMore({ url, items: [...(extra?.items ?? []), ...r.data], next: r.meta.next_cursor });
  };

  const setQuery = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) n.delete(k);
      else n.set(k, v);
    }
    const s = n.toString();
    // 주소만 바로 바꾼다 (router.replace는 서버를 한 번 다녀와 버튼을 눌러도 늦게 바뀌었다 — 이 화면은 브라우저에서 자료를 받는다)
    window.history.replaceState(null, "", s ? `${pathname}?${s}` : pathname);
  };
  const runSearch = () => setQuery({ q: cleanNewsQuery(input) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    runSearch();
  };
  // 한글을 치고 Enter 한 번이면 정확히 한 번 검색 (상단 검색창과 같은 규칙 — lib/client/ime-enter.ts).
  // 조합이 끝난 뒤 실행할 때는 마지막 글자까지 반영된 입력값을 써야 해서 최신 함수를 ref로 둔다
  const imeEnter = useRef(createImeEnter()).current;
  const runSearchRef = useRef(runSearch);
  useEffect(() => {
    runSearchRef.current = runSearch;
  });
  const clearSearch = () => {
    setDraft({ for: null, text: "" });
    setQuery({ q: null });
  };

  const c = country ? COUNTRY_BY_CODE.get(country) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold">{t("뉴스", "News")}</h1>
          <p className="text-sm text-muted">
            {mode === "demo"
              ? t("실제 뉴스 연결 준비 중입니다.", "Live news is not connected yet.")
              : t(
                  `마지막 수집 ${first?.meta.last_ingested_at ? formatDateTime(first.meta.last_ingested_at, timezone, lang) : "기록 없음"}`,
                  `Last collected ${first?.meta.last_ingested_at ? formatDateTime(first.meta.last_ingested_at, timezone, lang) : "never"}`,
                )}
          </p>
        </div>
        {c && (
          <span className="flex items-center gap-2 rounded-full bg-white py-1.5 pl-2 pr-1.5 text-sm font-semibold shadow-card">
            <Flag code={c.code} className="h-4 w-6" />
            {lang === "ko" ? c.name_ko : c.name_en}
            <button onClick={() => setQuery({ country: null })} aria-label={t("국가 필터 해제", "Clear country filter")} className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-soft hover:text-ink">
              ✕
            </button>
          </span>
        )}
      </div>

      <section className="rounded-3xl bg-white p-5 shadow-card">
        {/* 뉴스 검색: 제목·본문에 검색어가 들어 있는 기사만 (분야·국가와 함께 쓸 수 있다) */}
        <form role="search" aria-label={t("뉴스 검색", "Search news")} onSubmit={submit} className="mb-4 flex gap-2">
          <div className="relative flex-1">
            <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={input}
              maxLength={NEWS_QUERY_MAX}
              onChange={(e) => setDraft({ for: query, text: e.target.value })}
              onCompositionEnd={() => setTimeout(() => imeEnter.settled() && runSearchRef.current(), 0)}
              onKeyDown={(e) => {
                if (e.key === "Escape") imeEnter.cancel();
                if (e.key !== "Enter") return;
                e.preventDefault(); // 브라우저 기본 제출 대신 아래 규칙으로 한 번만
                if (imeEnter.keydown(e.nativeEvent.isComposing || e.keyCode === 229)) runSearch();
              }}
              aria-label={t("뉴스 검색어", "News search terms")}
              placeholder={t("뉴스 검색 (제목·본문, 예: 반도체)", "Search news (title & body, e.g. semiconductor)")}
              className="h-12 w-full rounded-xl bg-soft pl-10 pr-3 text-sm text-ink ring-1 ring-line outline-none transition placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-accent"
            />
          </div>
          <button type="submit" className="h-12 shrink-0 rounded-xl bg-accent px-5 text-sm font-bold text-white hover:bg-accent/90">
            {t("검색", "Search")}
          </button>
        </form>
        {query && (
          <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span>
              {t("검색어", "Search")} <b>“{query}”</b> {t("— 제목·본문에 들어 있는 기사", "— articles with it in the title or body")}
            </span>
            <button type="button" onClick={clearSearch} className="rounded-full px-2.5 py-1 text-xs font-semibold text-accent ring-1 ring-line hover:bg-soft">
              {t("검색 지우기", "Clear search")}
            </button>
          </p>
        )}
        <CategoryChips size="lg" value={category} onChange={(v) => setQuery({ category: v })} />
        <div className="mt-3">
          <AnalysisChips value={analysis} onChange={(v) => setQuery({ analysis: v })} />
        </div>
        <div className="mt-4">
          {state.status === "loading" || state.status === "idle" ? (
            <StateBox kind="loading" title={t("뉴스 불러오는 중", "Loading news")} />
          ) : state.status === "error" ? (
            <StateBox kind="error" title={t("뉴스를 불러오지 못했습니다", "Couldn't load news")} onRetry={state.error.retryable ? reload : undefined}>
              {errorText(state.error, "뉴스를 불러오지 못했습니다.", "Please try again.")}
            </StateBox>
          ) : items.length === 0 && query ? (
            <StateBox kind="empty" title={t("검색 결과가 없습니다", "No results")}>
              {t(
                `제목·본문에 “${query}”가 들어 있는 기사가 없습니다. 다른 단어로 찾아 보세요.`,
                `No article has “${query}” in its title or body. Try another word.`,
              )}
            </StateBox>
          ) : items.length === 0 && analysis ? (
            <StateBox kind="empty" title={analysis === "ready" ? t("분석 완료된 기사가 없습니다", "No analyzed articles") : t("분석을 기다리는 기사가 없습니다", "No articles waiting for analysis")}>
              {t("다른 분야를 고르거나 AI 분석을 '전체'로 바꿔 보세요.", "Pick another category or set AI analysis to “All”.")}
            </StateBox>
          ) : items.length === 0 ? (
            <StateBox kind="pending" title={t("뉴스 준비 중", "News coming soon")}>
              {t(
                "실제 해외 기사 수집과 AI 분석이 연결되면 분야별 뉴스가 출처와 함께 표시됩니다.",
                "Once live news collection and AI analysis are connected, news by category will appear here with sources.",
              )}
            </StateBox>
          ) : (
            <ul className="divide-y divide-line">
              {items.map((a) => (
                <li key={a.id} className="py-4 first:pt-0">
                  <ArticleRow a={a} lang={lang} followed={new Set()} />
                </li>
              ))}
            </ul>
          )}
          {next && (
            <button onClick={loadMore} className="mt-2 w-full rounded-xl bg-soft py-2.5 text-sm font-semibold text-ink-2 hover:bg-accent-soft">
              {t("더 보기", "Load more")}
            </button>
          )}
        </div>
      </section>
      <p className="text-center text-xs text-muted">
        {t("관심 대상과 연결된 기사만 보려면 ", "To see only articles linked to what you follow, open ")}
        <Link href="/feed" className="font-semibold text-accent">
          {t("관심 피드", "My feed")}
        </Link>
        {t("를 여세요.", ".")}
      </p>
    </div>
  );
}
