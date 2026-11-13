"use client";
// 탐색(홈) — 시안: 왼쪽 뉴스 · 가운데 지구본 카드(국가 카드 포함) · 오른쪽 AI 브리핑·시장·관심 국가
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useApi } from "@/lib/client/hooks";
import { useAccount } from "@/lib/client/account";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import type { Quote } from "@/lib/quotes/types";
import { Flag } from "../shared/Flag";
import type { GlobeCommand, GlobeLabel } from "./BriefGlobe";
import { COUNTRY_BENCHMARKS, CountryCard, isMarketCountry, MARKET_COUNTRIES, type CountryTab } from "./CountryCard";
import { fmtPrice, MarketTile, Pending, StockRow, stockHref } from "./market";
import { CategoryChips, IssueTicker, NewsListState, useNews } from "./news";
import type { Category } from "@/lib/contracts/domain";

const BriefGlobe = dynamic(() => import("./BriefGlobe"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 m-auto aspect-square max-h-[60%] animate-pulse rounded-full bg-[radial-gradient(circle,var(--color-globe-hi),var(--color-globe-lo))]" />,
});

const TAB_IDS: CountryTab[] = ["news", "market", "ai", "info"];

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** 넓은 화면(lg 이상)이면 국가 카드를 지구본 카드 안에, 아니면 아래에 하나만 그린다 */
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

export function useOverview() {
  const { state } = useApi<{ items: Quote[]; avUsage: { count: number; limit: number } }>("/api/quotes/overview");
  const data = state.status === "ok" ? state.data.data : null;
  const quotes = useMemo(() => (data ? new Map(data.items.map((q) => [q.id, q])) : null), [data]);
  return { quotes, avUsage: data?.avUsage ?? null, error: state.status === "error" ? state.error.message : null };
}

export function HomeDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const me = useAccount();
  const { quotes, avUsage, error } = useOverview();
  const wide = useWide();
  const [newsCategory, setNewsCategory] = useState<Category | null>(null);
  const news = useNews({ category: newsCategory, limit: 8 });
  const latest = useNews({ limit: 10 });

  // ?country 없음 → 첫 관심 국가(없으면 한국)를 연다. ?country= (빈 값) → 닫힘.
  const fallback = me.countries[0] ?? "KR";
  const raw = sp.get("country");
  const selected = raw === null ? fallback : raw ? raw.toUpperCase() : null;
  const valid = selected && COUNTRY_BY_CODE.has(selected) ? selected : null;
  const tabParam = sp.get("tab") as CountryTab | null;
  const tab: CountryTab = tabParam && TAB_IDS.includes(tabParam) ? tabParam : valid && isMarketCountry(valid) ? "market" : "info";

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

  const [command, setCommand] = useState<GlobeCommand | null>(null);
  const issue = useCallback((c: Omit<GlobeCommand, "seq">) => setCommand((p) => ({ ...c, seq: (p?.seq ?? 0) + 1 })), []);

  // 선택이 바뀔 때마다 그 나라 크기에 맞춰 줌
  const [focused, setFocused] = useState<string | null>(null);
  if (valid !== focused) {
    setFocused(valid);
    setCommand((p) => ({ kind: valid ? "focus" : "reset", code: valid ?? undefined, seq: (p?.seq ?? 0) + 1 }));
  }

  const select = useCallback((code: string) => setQuery({ country: code, tab: null }), [setQuery]);
  const close = useCallback(() => setQuery({ country: "", tab: null }), [setQuery]);

  const [failure, setFailure] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!webglAvailable()) setFailure("이 기기/브라우저에서 WebGL을 사용할 수 없습니다.");
      setChecked(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const onFailure = useCallback((r: string) => setFailure(r), []);

  // 지구본 이름표: 관심 국가 + 선택한 나라 말풍선(대표 시세)
  const labels = useMemo<GlobeLabel[]>(() => {
    const out: GlobeLabel[] = [];
    if (showLabels)
      for (const code of me.countries)
        if (code !== valid) out.push({ code, kind: "interest", title: COUNTRY_BY_CODE.get(code)?.name_ko ?? code });
    if (valid) {
      const q = isMarketCountry(valid) ? quotes?.get(COUNTRY_BENCHMARKS[valid][0]) : undefined;
      out.push({
        code: valid,
        kind: "selected",
        title: COUNTRY_BY_CODE.get(valid)?.name_ko ?? valid,
        subtitle: !isMarketCountry(valid)
          ? "시장 정보 준비 중"
          : q?.latest
            ? `${q.label} ${fmtPrice(q, q.latest.close)} ${q.latest.changePct != null ? `${q.latest.changePct > 0 ? "▲" : q.latest.changePct < 0 ? "▼" : ""}${Math.abs(q.latest.changePct).toFixed(2)}%` : ""}`
            : q?.error
              ? "시세를 불러오지 못함"
              : "시세 불러오는 중",
      });
    }
    return out;
  }, [me.countries, valid, quotes, showLabels]);

  const ctl = "grid h-10 w-10 place-items-center rounded-xl text-white/90 hover:bg-white/15";

  return (
    <div className="grid gap-4 xl:grid-cols-[272px_minmax(0,1fr)_280px]">
      {/* ── 가운데: 지구본 카드 ── */}
      <section aria-label="지구본" className="xl:order-2">
        <div className="relative h-[min(68dvh,640px)] overflow-hidden rounded-3xl bg-space shadow-panel xl:h-[calc(100dvh-var(--header-h)-40px)] xl:min-h-[600px]">
          {/* 오른쪽 여백은 애니메이션하지 않는다: right 값을 움직이면 지구본 캔버스가 매 프레임 다시 그려진다 */}
          <div className={`absolute inset-y-0 left-0 ${valid ? "right-0 lg:right-[352px]" : "right-0"}`}>
            {failure ? (
              <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
                <p className="text-base font-bold">지구본을 표시할 수 없습니다</p>
                <p className="max-w-sm text-white/75">{failure} 위 검색창으로 나라를 고를 수 있습니다.</p>
              </div>
            ) : (
              checked && (
                <BriefGlobe
                  selected={valid}
                  supported={[...MARKET_COUNTRIES]}
                  highlighted={me.countries}
                  labels={labels}
                  command={command}
                  onSelect={select}
                  onFailure={onFailure}
                />
              )
            )}
            {/* 왼쪽 세로 조작 버튼 (시안) */}
            <div role="toolbar" aria-label="지구본 조작" className="absolute left-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl bg-space/60 p-1 ring-1 ring-white/15 backdrop-blur-md">
              <button className={ctl} aria-label="처음 위치로" title="처음 위치로" onClick={() => (valid ? close() : issue({ kind: "reset" }))}>
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="7" />
                  <circle cx="12" cy="12" r="2.5" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
              </button>
              <button className={ctl} aria-label="확대" onClick={() => issue({ kind: "zoomIn" })}>
                <span aria-hidden className="text-xl leading-none">＋</span>
              </button>
              <button className={ctl} aria-label="축소" onClick={() => issue({ kind: "zoomOut" })}>
                <span aria-hidden className="text-xl leading-none">－</span>
              </button>
              <button className={`${ctl} ${showLabels ? "" : "opacity-50"}`} aria-pressed={showLabels} aria-label="관심 국가 이름표 표시" title="관심 국가 이름표" onClick={() => setShowLabels((v) => !v)}>
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                  <path d="m12 3 9 5-9 5-9-5 9-5Z" />
                  <path d="m3 13 9 5 9-5" />
                </svg>
              </button>
            </div>
            {/* 아래 이슈 띠 (시안): 최신 기사 */}
            <IssueTicker items={latest.items} />
            {!valid && (
              <p className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-space/65 px-4 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md">
                지구본에서 나라를 누르면 국가 정보가 열립니다
              </p>
            )}
          </div>

          {/* 국가 카드: 넓은 화면은 지구본 카드 안 오른쪽, 좁은 화면은 아래 */}
          {valid && wide && (
            <div className="absolute bottom-3 right-3 top-3 w-[340px]">
              <CountryCard key={valid} code={valid} tab={tab} onTab={(t) => setQuery({ tab: t })} onClose={close} quotes={quotes} />
            </div>
          )}
        </div>
        {valid && !wide && (
          <div className="mt-4">
            <CountryCard key={valid} code={valid} tab={tab} onTab={(t) => setQuery({ tab: t })} onClose={close} quotes={quotes} />
          </div>
        )}
      </section>

      {/* ── 왼쪽: 오늘의 글로벌 뉴스 ── */}
      <aside aria-label="오늘의 글로벌 뉴스" className="rounded-3xl bg-white p-5 shadow-card xl:order-1">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">오늘의 글로벌 뉴스</h2>
          <Link href="/news" className="text-xs font-semibold text-accent">
            더보기
          </Link>
        </div>
        <div className="mt-3">
          <CategoryChips value={newsCategory} onChange={setNewsCategory} />
        </div>
        <div className="mt-3">
          <NewsListState items={news.items} error={news.error} onRetry={news.reload} empty="실제 해외 기사 수집과 AI 분석이 연결되면 오늘의 주요 뉴스가 분야별로 표시됩니다." />
        </div>
      </aside>

      {/* ── 오른쪽: AI 브리핑 · 시장 · 관심 국가 · 관심 종목 ── */}
      <aside aria-label="브리핑과 시장" className="space-y-4 xl:order-3">
        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-accent-2-soft text-accent-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                  <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
                </svg>
              </span>
              AI 브리핑
            </h2>
            <span className="text-xs text-muted">업데이트 전</span>
          </div>
          <div className="mt-3 flex gap-1.5">
            {["핵심 요약", "주요 이슈", "시장 전망"].map((c, i) => (
              <span key={c} className={`rounded-full px-3 py-1 text-xs font-semibold ${i === 0 ? "bg-accent text-white" : "bg-soft text-ink-2"}`}>
                {c}
              </span>
            ))}
          </div>
          <Pending className="mt-3" title="AI 브리핑 준비 중">실제 뉴스와 AI 분석이 연결되면 오늘의 핵심 요약이 표시됩니다.</Pending>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">시장</h2>
            <Link href="/market" className="text-xs font-semibold text-accent">
              전체 보기
            </Link>
          </div>
          {error ? (
            <p className="mt-3 text-sm text-bad">시세를 불러오지 못했습니다: {error}</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <MarketTile q={quotes?.get("KOSPI")} label="KOSPI" href={stockHref("KOSPI")} />
              <MarketTile q={quotes?.get("FX:USDKRW")} label="USD/KRW" href={stockHref("FX:USDKRW")} />
              <MarketTile q={quotes?.get("KOSDAQ")} label="KOSDAQ" href={stockHref("KOSDAQ")} />
              <MarketTile q={quotes?.get("US:SPY")} label="S&P 500 (SPY)" href={stockHref("US:SPY")} />
              <MarketTile q={quotes?.get("US:QQQ")} label="나스닥 100 (QQQ)" href={stockHref("US:QQQ")} />
              <div className="flex flex-col justify-center rounded-xl bg-soft p-3 text-[11px] leading-relaxed text-muted">
                <span className="font-semibold text-ink-2">일별 종가 기준</span>
                <span>한국 KRX</span>
                <span>미국 Alpha Vantage</span>
                {avUsage && <span>AV 오늘 {avUsage.count}/{avUsage.limit}회</span>}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">관심 국가</h2>
            <Link href="/interests" className="text-xs font-semibold text-accent">
              관리
            </Link>
          </div>
          {me.countries.length ? (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {me.countries.map((code) => (
                <button
                  key={code}
                  onClick={() => select(code)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl p-2 text-xs font-semibold hover:bg-soft ${code === valid ? "bg-accent-soft text-accent" : "text-ink-2"}`}
                >
                  <Flag code={code} className="h-6 w-9" />
                  <span className="w-full truncate text-center">{COUNTRY_BY_CODE.get(code)?.name_ko ?? code}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted">지구본에서 나라를 고른 뒤 국가 카드의 “☆ 관심 국가”를 누르면 여기와 지구본에 표시됩니다{me.signedIn ? "" : " (로그인 필요)"}.</p>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">관심 종목</h2>
            <Link href="/interests" className="text-xs font-semibold text-accent">
              관리
            </Link>
          </div>
          {me.stocks.length ? (
            <ul className="mt-1 divide-y divide-line">
              {me.stocks.slice(0, 6).map((id) => (
                <StockRow key={id} id={id} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted">종목을 검색해 상세 화면이나 검색 결과의 ☆를 누르면 추가됩니다{me.signedIn ? "" : " (로그인 필요)"}.</p>
          )}
          {me.stocks.length > 6 && <p className="mt-1 text-xs text-muted">외 {me.stocks.length - 6}개는 관리 화면에서 볼 수 있습니다</p>}
        </section>
      </aside>
    </div>
  );
}
