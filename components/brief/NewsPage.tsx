"use client";
// 뉴스: 수집·분석된 기사 전체 목록 (분야 · 국가로 거르기, 더 보기)
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CATEGORIES, type ArticleCard, type Category } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { formatDateTime } from "@/lib/client/format";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { ArticleRow, StateBox } from "../shared/ui";
import { CategoryChips } from "./news";

export function NewsPage() {
  const { t, lang, timezone, mode, errorText } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const rawCat = sp.get("category");
  const category = (CATEGORIES as readonly string[]).includes(rawCat ?? "") ? (rawCat as Category) : null;
  const rawCountry = sp.get("country")?.toUpperCase() ?? null;
  const country = rawCountry && COUNTRY_BY_CODE.has(rawCountry) ? rawCountry : null;

  const qs = new URLSearchParams({ limit: "20" });
  if (category) qs.set("category", category);
  if (country) qs.set("country", country);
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
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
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
        <CategoryChips value={category} onChange={(v) => setQuery({ category: v })} />
        <div className="mt-4">
          {state.status === "loading" || state.status === "idle" ? (
            <StateBox kind="loading" title={t("뉴스 불러오는 중", "Loading news")} />
          ) : state.status === "error" ? (
            <StateBox kind="error" title={t("뉴스를 불러오지 못했습니다", "Couldn't load news")} onRetry={state.error.retryable ? reload : undefined}>
              {errorText(state.error, "뉴스를 불러오지 못했습니다.", "Please try again.")}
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
