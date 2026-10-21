"use client";
import type { Category } from "@/lib/contracts/domain";
import { CATEGORY_LABEL } from "../shared/ui";
import { GLASS } from "./GlobeView";

const ICONS: Record<Category | "all", string> = {
  all: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  economy: "M4 19h16M6 15l4-4 3 3 6-7M15 7h4v4",
  politics: "M4 9l8-5 8 5H4zM5 20h14M7 9v8M11 9v8M13 9v8M17 9v8",
  technology: "M8 8h8v8H8zM5 10h3M5 14h3M16 10h3M16 14h3M10 5v3M14 5v3M10 16v3M14 16v3",
  society: "M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.2c3 .2 5 2.5 5 5.8",
};

const ORDER: (Category | null)[] = [null, "economy", "politics", "technology", "society"];

/**
 * News categories pinned to the left edge (desktop) or a top chip row (mobile). Choosing one
 * filters the country panel and tints countries that have recent articles in that category.
 */
export function CategoryRail({ value, counts, onChange }: { value: Category | null; counts: Partial<Record<Category | "all", number>>; onChange(c: Category | null): void }) {
  return (
    <nav
      aria-label="뉴스 분야"
      className={`${GLASS} fixed z-20 flex gap-1 rounded-2xl p-1.5 max-md:inset-x-3 max-md:top-[calc(var(--header-h)+8px)] max-md:overflow-x-auto md:left-4 md:top-1/2 md:-translate-y-1/2 md:flex-col`}
    >
      {ORDER.map((c) => {
        const key = c ?? "all";
        const active = value === c;
        const n = counts.all != null ? (counts[key] ?? 0) : undefined;
        return (
          <button
            key={key}
            aria-pressed={active}
            onClick={() => onChange(c)}
            className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition md:w-[92px] md:flex-col md:gap-1 md:px-2 md:py-3 md:text-xs ${
              active ? "bg-white text-slate-900 shadow" : "text-white/85 hover:bg-white/12"
            }`}
          >
            <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 md:h-6 md:w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d={ICONS[key]} />
            </svg>
            <span className="whitespace-nowrap">{c ? CATEGORY_LABEL[c] : "전체"}</span>
            {n != null && <span className={`text-[10px] font-medium ${active ? "text-slate-500" : "text-white/55"}`}>{n}건</span>}
          </button>
        );
      })}
    </nav>
  );
}
