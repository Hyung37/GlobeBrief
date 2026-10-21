"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CATEGORIES, type ArticleCard, type Category, type Country } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { useApp } from "../providers/AppProvider";
import { ArticleRow, CATEGORY_LABEL, StateBox } from "../shared/ui";
import { CategoryRail } from "./CategoryRail";
import { CountryPanel } from "./CountryPanel";
import { GLASS, GlobeView } from "./GlobeView";
import type { GlobeCommand } from "./GlobeCanvas";

/** Right-side dock on desktop, bottom sheet on mobile. The globe stays visible beside it. */
function Dock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      className="fixed z-30 overflow-y-auto overscroll-contain rounded-2xl shadow-[0_24px_80px_rgb(0_0_0/0.45)] max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[56dvh] max-md:rounded-b-none md:bottom-4 md:right-4 md:top-[calc(var(--header-h)+12px)] md:w-[min(640px,46vw)]"
    >
      {children}
    </div>
  );
}

const RECENT_LIMIT = 50;

/**
 * 세계 탐색 (design 2026-10-14 v2): full-screen Earth in space, news categories on the left
 * edge, country panel docked on the right. URL (?country, ?tab, ?category) is the source of truth.
 */
export function HomeClient() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { lang } = useApp();

  const selected = sp.get("country")?.toUpperCase() ?? null;
  const tab = sp.get("tab") === "markets" ? "markets" : "news";
  const catParam = sp.get("category");
  const category = (CATEGORIES as readonly string[]).includes(catParam ?? "") ? (catParam as Category) : null;

  const { state: countriesState } = useApi<Country[]>("/api/countries");
  const { state: recentState } = useApi<ArticleCard[]>(`/api/news?limit=${RECENT_LIMIT}`);
  const countries = countriesState.status === "ok" ? countriesState.data.data : null;
  const recent = useMemo(() => (recentState.status === "ok" ? recentState.data.data : []), [recentState]);

  // Category counts and the countries to tint come from the same recent-articles window.
  const counts = useMemo(() => {
    const c: Partial<Record<Category | "all", number>> = { all: recent.length };
    for (const a of recent) if (a.category) c[a.category] = (c[a.category] ?? 0) + 1;
    return c;
  }, [recent]);
  const highlighted = useMemo(() => {
    if (!category) return [];
    const set = new Set<string>();
    for (const a of recent) if (a.category === category) for (const c of a.countries) if (c.role !== "background") set.add(c.code);
    return [...set];
  }, [recent, category]);

  const [command, setCommand] = useState<GlobeCommand | null>(null);
  const issue = useCallback((c: Omit<GlobeCommand, "seq">) => setCommand((prev) => ({ ...c, seq: (prev?.seq ?? 0) + 1 })), []);

  // Focus (size-dependent zoom) whenever the selected country changes, incl. header search and initial URL.
  const [focused, setFocused] = useState<string | null>(null);
  if (selected && selected !== focused) {
    setFocused(selected);
    setCommand((prev) => ({ kind: "focus", code: selected, seq: (prev?.seq ?? 0) + 1 }));
  }

  const [headlinesOpen, setHeadlinesOpen] = useState(false);

  const setQuery = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null) next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, sp],
  );

  const select = useCallback((code: string) => setQuery({ country: code, tab: null }), [setQuery]);
  const close = useCallback(() => {
    setFocused(null);
    setQuery({ country: null, tab: null });
    issue({ kind: "reset" });
  }, [setQuery, issue]);

  useEffect(() => {
    if (!selected && !headlinesOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selected) close();
      else setHeadlinesOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, headlinesOpen, close]);

  const country = useMemo(() => countries?.find((c) => c.code === selected) ?? null, [countries, selected]);
  const newsCountries = useMemo(() => (countries ?? []).filter((c) => c.news_supported).map((c) => c.code), [countries]);
  const docked = !!selected || headlinesOpen;

  return (
    <>
      {/* Space + globe, full screen (behind the transparent header). Shifts left when a dock is open. */}
      {/* Same starfield as the WebGL background, so the strip uncovered by the shift still shows space. */}
      <div className="fixed inset-0 z-0 bg-[#000005] bg-[url(/textures/night-sky.jpg)] bg-cover bg-center">
        <div className={`absolute inset-0 transition-transform duration-700 ease-out ${docked ? "max-md:-translate-y-[22dvh] md:-translate-x-[min(330px,23vw)]" : ""}`}>
          <GlobeView
            selected={selected}
            newsCountries={newsCountries}
            highlighted={highlighted}
            highlightLabel={category ? `${CATEGORY_LABEL[category]} 기사가 있는 국가 (최근 ${RECENT_LIMIT}건 기준)` : null}
            onSelect={select}
            command={command}
            issue={issue}
            dimmed={docked}
          />
        </div>
      </div>

      <CategoryRail value={category} counts={counts} onChange={(c) => setQuery({ category: c })} />

      {selected ? (
        <Dock label="국가 정보">
          {country ? (
            <CountryPanel
              key={country.code}
              country={country}
              tab={tab}
              category={category}
              onTab={(t) => setQuery({ tab: t === "news" ? null : t })}
              onCategory={(c) => setQuery({ category: c })}
              onClose={close}
            />
          ) : countries ? (
            <div className="rounded-2xl bg-white p-6">
              <StateBox kind="unsupported" title={`알 수 없는 국가 코드: ${selected}`} />
            </div>
          ) : (
            <div className="skeleton h-96 rounded-2xl" />
          )}
        </Dock>
      ) : headlinesOpen ? (
        <Dock label="최신 분석 기사">
          <section className="min-h-full rounded-2xl bg-white p-5 @container sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold tracking-tight">최신 분석 기사</h2>
              <button onClick={() => setHeadlinesOpen(false)} aria-label="최신 기사 닫기" className="grid h-9 w-9 place-items-center rounded-full text-ink-2 hover:bg-soft">
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <p className="mt-1 text-sm text-ink-2">{category ? `${CATEGORY_LABEL[category]} 분야 · ` : ""}지구본에서 국가를 누르면 국가별 뉴스와 시장 정보를 볼 수 있습니다.</p>
            <div className="mt-4">
              {recentState.status === "loading" ? (
                <StateBox kind="loading" title="불러오는 중" />
              ) : recentState.status === "error" ? (
                <StateBox kind="error" title="기사를 불러오지 못했습니다">{recentState.error.message}</StateBox>
              ) : (
                (() => {
                  const list = recent.filter((a) => !category || a.category === category).slice(0, 12);
                  return list.length === 0 ? (
                    <StateBox kind="empty" title="표시할 기사가 없습니다" />
                  ) : (
                    <ul className="divide-y divide-line">
                      {list.map((a) => (
                        <li key={a.id} className="py-4 first:pt-0">
                          <ArticleRow a={a} lang={lang} />
                        </li>
                      ))}
                    </ul>
                  );
                })()
              )}
            </div>
          </section>
        </Dock>
      ) : (
        <button
          onClick={() => setHeadlinesOpen(true)}
          className={`${GLASS} fixed z-20 flex items-center gap-2 rounded-2xl px-3.5 py-3 text-sm font-semibold hover:bg-slate-900/70 max-md:bottom-20 max-md:right-3 md:right-4 md:top-1/2 md:-translate-y-1/2 md:flex-col md:px-2.5 md:py-4`}
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M5 5h14v14H5zM8 9h8M8 12h8M8 15h5" />
          </svg>
          <span className="md:[writing-mode:vertical-rl]">최신 기사</span>
          {recent.length > 0 && <span className="rounded-full bg-sky-400/90 px-1.5 text-[10px] font-bold text-slate-950">{recent.length}</span>}
        </button>
      )}
    </>
  );
}
