"use client";
// 검색창 + 자동완성 목록. 이름 일부·초성(ㅅㅅㅈㅈ)·줄임말(삼전)·입력 중 글자·코드·한글 별칭(애플)으로 찾는다.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { prepare, search } from "@/lib/quotes/search.mjs";
import { apiFetch } from "@/lib/client/api";
import { createImeEnter } from "@/lib/client/ime-enter";
import { COUNTRY_LIST } from "@/lib/countries";
import type { UniverseItem } from "@/lib/quotes/types";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { Meta } from "../shared/ui";
import { Change, fmtNum } from "./market";
import { StarButton } from "./Star";

type Prepared = ReturnType<typeof prepare>;
interface Universe {
  all: Prepared;
  KR: Prepared;
  US: Prepared;
  errors: { market: string; message: string; hint: string }[];
}

// 전 종목 목록(약 1.5MB)은 한 번만 받아 모든 검색창이 같이 쓴다
let universe: Promise<Universe> | null = null;
function loadUniverse(): Promise<Universe> {
  universe ??= apiFetch<{ items: UniverseItem[]; errors: Universe["errors"] }>("/api/quotes/universe")
    .then(({ data }) => ({
      all: prepare(data.items),
      KR: prepare(data.items.filter((i) => i.country === "KR")),
      US: prepare(data.items.filter((i) => i.country === "US")),
      errors: data.errors,
    }))
    .catch((e) => {
      universe = null;
      throw e;
    });
  return universe;
}

// 나라: 표시 언어 이름 + 다른 언어 이름(별칭) + ISO 코드. 어느 언어로 쳐도 찾는다
const COUNTRIES = {
  ko: prepare(COUNTRY_LIST.map((c) => ({ id: c.code, code: c.code, name: c.name_ko, aliases: [c.name_en] }))),
  en: prepare(COUNTRY_LIST.map((c) => ({ id: c.code, code: c.code, name: c.name_en, aliases: [c.name_ko] }))),
};

type Hit = { type: "country"; id: string; code: string; name: string; aliases: string[]; hit: number; highlight: number[] }
  | ({ type: "stock"; hit: number; highlight: number[] } & UniverseItem);

/** 맞은 글자에 밑줄. highlight 위치는 공백을 뺀 글자 기준 */
function Marked({ text, idx }: { text: string; idx: number[] }) {
  const hit = new Set(idx);
  let k = 0;
  return (
    <>
      {[...text].map((c, i) => {
        if (/\s/.test(c)) return c;
        return hit.has(k++) ? (
          <mark key={i} className="bg-transparent text-accent underline underline-offset-2">
            {c}
          </mark>
        ) : (
          c
        );
      })}
    </>
  );
}

interface Props {
  /** 종목 검색 범위. null이면 종목은 찾지 않는다 */
  stocks: "all" | "KR" | "US" | null;
  countries?: boolean;
  placeholder: string;
  /** 화면 낭독기용 이름. 없으면 placeholder를 쓴다 */
  label?: string;
  /** 항목을 고르면 (관심 등록은 하지 않는다 — 별표로만 등록) */
  onPickStock?(item: UniverseItem): void;
  onPickCountry?(code: string): void;
  className?: string;
  /** 어두운 배경 위 (지구본 카드 안) */
  dark?: boolean;
}

export function SearchBox({ stocks, countries = false, placeholder, label, onPickStock, onPickCountry, className = "", dark = false }: Props) {
  const { t, lang, errorText } = useApp();
  const listId = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [u, setU] = useState<Universe | null>(null);
  const [loadError, setLoadError] = useState<{ e: unknown } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // 한글 조합 중 Enter를 조합이 끝난 뒤 한 번만 처리 (lib/client/ime-enter.ts)
  const imeEnter = useRef(createImeEnter()).current;

  // 처음 입력할 때 종목 목록을 받는다
  useEffect(() => {
    if (!stocks || !open || u) return;
    loadUniverse().then(
      (v) => {
        setLoadError(null);
        setU(v);
      },
      (e: unknown) => setLoadError({ e }),
    );
  }, [stocks, open, u]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const hits = useMemo<Hit[]>(() => {
    if (!q.trim()) return [];
    const out: Hit[] = [];
    if (countries) for (const c of search(COUNTRIES[lang], q, 4)) out.push({ type: "country", ...c } as Hit);
    if (stocks && u) for (const s of search(u[stocks], q, countries ? 8 : 10)) out.push({ type: "stock", ...s } as Hit);
    return out;
  }, [q, countries, stocks, u, lang]);

  const pick = (h: Hit | undefined) => {
    if (!h) return;
    if (h.type === "country") onPickCountry?.(h.code);
    else onPickStock?.(h);
    setQ("");
    setOpen(false);
  };
  // 조합이 끝난 뒤의 Enter는 그때의 검색 결과로 고른다 (렌더마다 최신 값으로)
  const pickFirst = useRef(() => {});
  useEffect(() => {
    pickFirst.current = () => pick(hits[active] ?? hits[0]);
  });

  const missing = u?.errors.filter((e) => stocks === "all" || (stocks === "US" ? e.market === "US" : e.market !== "US")) ?? [];

  return (
    <div ref={box} className={`relative ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${dark ? "text-white/60" : "text-muted"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={q}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-label={label ?? placeholder}
        aria-expanded={open && !!q.trim()}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onCompositionEnd={() => {
          // 입력값이 반영된 다음 차례에 미뤄 둔 Enter를 처리한다 (Windows 한글 입력기)
          setTimeout(() => imeEnter.settled() && pickFirst.current(), 0);
        }}
        onKeyDown={(e) => {
          // 조합 중에는 모든 키가 key "Process"(keyCode 229)로 오므로 Enter는 실제 키 위치(code)로도 알아본다
          const composing = e.nativeEvent.isComposing;
          if (e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter") {
            if (!composing) e.preventDefault(); // 조합 중에는 막지 않는다 — 글자 확정은 입력기가 끝내게
            if (imeEnter.keydown(composing)) pick(hits[active] ?? hits[0]);
            return;
          }
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (!hits.length) return;
            e.preventDefault();
            setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
          } else if (e.key === "Escape") {
            imeEnter.cancel();
            setOpen(false);
          }
        }}
        className={`h-10 w-full rounded-full pl-10 pr-4 text-sm outline-none transition ${
          dark
            ? "bg-white/10 text-white ring-1 ring-white/20 placeholder:text-white/50 focus:ring-sky-300"
            : "bg-soft text-ink ring-1 ring-line placeholder:text-muted focus:bg-white focus:ring-accent"
        }`}
      />
      {open && q.trim() && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[420px] overflow-y-auto rounded-2xl border border-line bg-white p-1.5 text-ink shadow-panel">
          {hits.map((h, i) => (
            <li
              key={`${h.type}:${h.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(h);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === active ? "bg-accent-soft" : ""}`}
            >
              {h.type === "country" ? (
                <>
                  <Flag code={h.code} className="h-5 w-7" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      <Marked text={h.name} idx={h.hit === 0 ? h.highlight : []} />
                    </span>
                    <span className="block text-xs text-muted">{h.hit > 0 ? <Marked text={h.aliases[h.hit - 1]} idx={h.highlight} /> : h.aliases[0]} · {t("국가", "Country")}</span>
                  </span>
                  <StarButton kind="country" target={h.code} name={h.name} />
                </>
              ) : (
                <>
                  <Flag code={h.country} className="h-4 w-6" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {h.hit > 0 ? (
                        <>
                          <Marked text={h.aliases[h.hit - 1]} idx={h.highlight} /> <span className="font-normal text-muted">{h.name}</span>
                        </>
                      ) : (
                        <Marked text={h.name} idx={h.hit === 0 ? h.highlight : []} />
                      )}
                    </span>
                    <Meta
                      className="text-xs text-muted"
                      items={[h.hit === -1 ? <mark className="bg-transparent text-accent underline underline-offset-2">{h.code}</mark> : h.code, h.exchange, h.etf && "ETF"]}
                    />
                  </span>
                  {h.close != null && (
                    <span className="text-right text-xs tabular-nums">
                      <span className="block font-semibold">{t(`${fmtNum(h.close, 0)}원`, `₩${fmtNum(h.close, 0)}`)}</span>
                      <Change pct={h.changePct ?? null} />
                    </span>
                  )}
                  <StarButton kind="stock" target={h.id} name={h.aliases[0] ?? h.name} />
                </>
              )}
            </li>
          ))}
          {hits.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted">
              {stocks && !u && !loadError
                ? t("종목 목록 불러오는 중…", "Loading stock list…")
                : loadError
                  ? t("종목 목록을 불러오지 못했습니다: ", "Couldn't load the stock list: ") + errorText(loadError.e, "알 수 없는 오류", "unknown error")
                  : t(`"${q.trim()}"와 비슷한 항목이 없습니다`, `No matches for "${q.trim()}"`)}
            </li>
          )}
          {missing.map((m) => (
            <li key={m.market} className="px-3 py-2 text-xs text-warn">
              {t(`${m.market} 종목 검색 불가`, `${m.market} stock search unavailable`)}: {m.hint || m.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
