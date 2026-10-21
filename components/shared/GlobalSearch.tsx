"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Entity } from "@/lib/contracts/domain";
import { searchCountries } from "@/lib/countries";
import { apiFetch } from "@/lib/client/api";
import { useApp } from "../providers/AppProvider";
import { Flag } from "./Flag";

type Result = { kind: "country"; code: string; label: string; sub: string } | { kind: "entity"; e: Entity; label: string; sub: string };

const TYPE_LABEL: Record<string, string> = { country: "국가", company: "기업", industry: "산업", event: "사건", instrument: "자산" };

/** Header search: countries open the globe panel, catalog entities open interest registration. */
export function GlobalSearch({ autoFocus = false, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const { lang } = useApp();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [entities, setEntities] = useState<{ q: string; list: Entity[] }>({ q: "", list: [] });
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const s = q.trim();
    if (!s) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      apiFetch<Entity[]>(`/api/entities?q=${encodeURIComponent(s)}`, { signal: ctl.signal })
        .then((r) => setEntities({ q: s, list: r.data }))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const results = useMemo<Result[]>(() => {
    const s = q.trim();
    if (!s) return [];
    const countries: Result[] = searchCountries(s)
      .slice(0, 5)
      .map((c) => ({ kind: "country", code: c.code, label: lang === "ko" ? c.name_ko : c.name_en, sub: lang === "ko" ? c.name_en : c.name_ko }));
    const ents: Result[] = (entities.q === s ? entities.list : [])
      .filter((e) => e.type !== "country")
      .slice(0, 5)
      .map((e) => ({ kind: "entity", e, label: e.name[lang], sub: `${TYPE_LABEL[e.type]} · ${lang === "ko" ? e.name.en : e.name.ko}` }));
    return [...countries, ...ents];
  }, [q, entities, lang]);

  const choose = (r: Result) => {
    if (r.kind === "country") router.push(`/?country=${r.code}`);
    else router.push(`/interests?q=${encodeURIComponent(r.e.name.ko)}`);
    setQ("");
    setOpen(false);
    onDone?.();
  };

  return (
    <div className="relative w-full">
      <label htmlFor={`${listId}-in`} className="sr-only">
        국가 · 기업 · 산업 검색
      </label>
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-ink-2 group-data-[overlay]:text-white/70" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={input}
        id={`${listId}-in`}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        value={q}
        placeholder="국가 · 기업 · 산업 검색"
        className="h-10 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm placeholder:text-muted focus:border-accent group-data-[overlay]:border-white/20 group-data-[overlay]:bg-white/10 group-data-[overlay]:text-white group-data-[overlay]:placeholder:text-white/60"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            choose(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            onDone?.();
          }
        }}
      />
      {open && q.trim() && (
        <ul id={listId} role="listbox" className="absolute z-50 mt-1.5 max-h-80 w-full overflow-auto rounded-xl border border-line bg-white py-1.5 shadow-[var(--shadow-card)]">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-muted">검색 결과가 없습니다</li>}
          {results.map((r, i) => (
            <li
              key={r.kind === "country" ? r.code : r.e.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(r)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm ${i === active ? "bg-accent-soft" : ""}`}
            >
              {r.kind === "country" ? (
                <Flag code={r.code} className="h-3.5 w-5" />
              ) : (
                <span aria-hidden className="grid h-5 w-5 place-items-center rounded bg-accent-soft text-[10px] font-bold text-accent">
                  {TYPE_LABEL[r.e.type][0]}
                </span>
              )}
              <span className="font-medium">{r.label}</span>
              <span className="truncate text-xs text-muted">{r.sub}</span>
              <span className="ml-auto text-xs text-muted">{r.kind === "country" ? "지구본" : "관심 등록"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
