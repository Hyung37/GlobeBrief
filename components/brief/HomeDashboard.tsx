"use client";
// 탐색(홈) — 시안: 왼쪽 뉴스 · 가운데 지구본 카드(국가 카드 포함) · 오른쪽 AI 브리핑·시장·관심 국가
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useApi } from "@/lib/client/hooks";
import { useAccount } from "@/lib/client/account";
import { canSeeFlights } from "@/lib/auth/plan";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { COUNTRY_BY_CODE, countryName } from "@/lib/countries";
import { nextSelection } from "@/lib/globe/select";
import type { Quote } from "@/lib/quotes/types";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import type { GlobeCommand, GlobeLabel } from "./BriefGlobe";
import { COUNTRY_BENCHMARKS, CountryCard, isMarketCountry, MARKET_COUNTRIES, type CountryTab } from "./CountryCard";
import { fmtPrice, MarketTile, Pending, quoteLabel, StockRow, stockHref } from "./market";
import { CategoryChips, IssueTicker, NewsListState, useNews } from "./news";
import { useAutoRotate } from "./useAutoRotate";
import { useGlobeShortcuts } from "./useGlobeShortcuts";
import { ShortcutHelp, ShortcutHelpButton } from "./ShortcutHelp";
import { LayerCountBadge, LayersIcon, TagIcon, ToolbarDivider } from "./globeToolbar";
import { useFadingHint } from "./useFadingHint";
import { useGlobeLayers, type LayerId } from "./useGlobeLayers";
import { LAYER_INFO_STACK, LayerPanel, LayerStatus } from "./GlobeLayers";
import { LayerPickCard } from "./PickCards";
import type { GlobeConflicts, LayerPick } from "./BriefGlobe";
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
  const { errorText } = useApp();
  const { state } = useApi<{ items: Quote[]; avUsage: { count: number; limit: number } | null }>("/api/quotes/overview");
  const data = state.status === "ok" ? state.data.data : null;
  const quotes = useMemo(() => (data ? new Map(data.items.map((q) => [q.id, q])) : null), [data]);
  // error는 표시 언어 문장 (한국어는 서버 문장 그대로)
  const error = state.status === "error" ? errorText(state.error, state.error.message, "The price service did not respond.") : null;
  return { quotes, avUsage: data?.avUsage ?? null, error };
}

/** 시세가 있는 나라 (지구본에 넘기는 배열은 한 번만 만든다 — 렌더마다 새 배열이면 나라 다각형 층 전체를 다시 계산한다) */
const SUPPORTED_COUNTRIES = [...MARKET_COUNTRIES];

export function HomeDashboard() {
  const { t, lang } = useApp();
  const pathname = usePathname();
  const sp = useSearchParams();
  const me = useAccount();
  const { quotes, avUsage, error } = useOverview();
  const wide = useWide();
  const [newsCategory, setNewsCategory] = useState<Category | null>(null);
  const news = useNews({ category: newsCategory, limit: 8 });
  const latest = useNews({ limit: 10 });

  // 시작 화면은 전체 지구본, 선택 없음. ?country=JP 처럼 주소에 있을 때만 그 나라를 연다 (빈 값도 선택 없음).
  const raw = sp.get("country");
  const selected = raw ? raw.toUpperCase() : null;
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
      // 주소만 바로 바꾼다 (Next가 useSearchParams에 반영) — router.replace는 서버를 한 번 다녀와
      // 나라를 눌러도 약 1초 넘게 늦게 선택됐고, 그 사이 다시 누르면 선택 해제로 처리됐다 (2026-11-28)
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, sp],
  );

  const [command, setCommand] = useState<GlobeCommand | null>(null);
  const issue = useCallback((c: Omit<GlobeCommand, "seq">) => setCommand((p) => ({ ...c, seq: (p?.seq ?? 0) + 1 })), []);

  // 회전 (메인과 둘러보기가 같이 씀): 메인에 들어오면 돌고(동작 줄이기 설정이면 멈춤), ⏸/▶ 버튼으로 조작.
  // 지구본을 마우스 왼쪽 버튼으로 누르거나 나라를 고르면 멈추고, 저절로 다시 돌지 않는다.
  // 둘러보기에 들어갈 때는 '자동 회전' 설정을 따른다
  const { rotating, play, pause, stop } = useAutoRotate(true, { initial: true });
  // 선택이 바뀔 때마다 그 나라 크기에 맞춰 줌
  const [focused, setFocused] = useState<string | null>(null);
  if (valid !== focused) {
    setFocused(valid);
    // 나라를 고르면 회전을 멈춘다 (돌면 고른 나라가 화면 밖으로 간다)
    if (valid) pause();
    setCommand((p) => ({ kind: valid ? "focus" : "reset", code: valid ?? undefined, seq: (p?.seq ?? 0) + 1 }));
  }

  const select = useCallback((code: string) => setQuery({ country: code, tab: null }), [setQuery]);
  const close = useCallback(() => setQuery({ country: null, tab: null }), [setQuery]);
  // 지구본에서 이미 선택한 나라를 다시 누르면 선택 취소 (국가 카드 ✕와 같음)
  const toggleCountry = useCallback(
    (code: string) => {
      const next = nextSelection(valid, code);
      if (next) select(next);
      else close();
    },
    [valid, close, select],
  );

  // 지구본을 그릴 수 없는 이유 (BriefGlobe가 준 표시 문장, 또는 "webgl" — 그릴 때 표시 언어로 바꾼다)
  const [failure, setFailure] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!webglAvailable()) setFailure("webgl");
      setChecked(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const onFailure = useCallback((r: string) => setFailure(r), []);

  // ── 둘러보기: 지구본만 브라우저 창 가득(우주 배경). 같은 지구본을 그대로 키우므로 보던 위치·선택이 유지된다.
  const [explore, setExplore] = useState(false);
  const [autoRotateOn, setAutoRotateOn] = useState(true);
  // 위쪽 안내 문구: 들어가고 5초 뒤 흐려지고, 마우스를 위쪽에 올리면 다시 보인다
  const hint = useFadingHint(explore);
  const enterExplore = () => {
    setExplore(true);
    hint.poke();
    if (autoRotateOn) play(); // 들어가자마자 회전
    else pause();
  };
  // 재미 레이어(위성·지진·비행기)는 둘러보기에서만 보이고, 둘러보기 중일 때만 자료를 받는다.
  // 비행기: live는 회원 전용(+ 구독자 전용 스위치, lib/auth/plan.ts). 서버가 세션으로 다시 확인한다
  const flightsAllowed = canSeeFlights(me.user, PUBLIC_DATA_MODE);
  // 분쟁 지역은 회원 둘러보기에서만 (비회원은 GuestHome — 위성·지진만)
  const layers = useGlobeLayers(explore, flightsAllowed, true);
  const flightsData = layers.flights.data;
  const flightLayer = useMemo(
    () => (explore && flightsAllowed && layers.flightList && flightsData ? { list: layers.flightList, maxSec: flightsData.refreshSec + 120 } : undefined),
    [explore, flightsAllowed, layers.flightList, flightsData],
  );
  // 분쟁·폭력: 나라별 연간 폭력(사망자 단계)과 최근 사건 지점
  const conflictsData = layers.conflicts.data;
  const conflictLayer = useMemo<GlobeConflicts | undefined>(
    () =>
      explore && conflictsData
        ? {
            year: conflictsData.year,
            countries: new Map(conflictsData.countries.map((c) => [c.code, c])),
            points: conflictsData.points,
            recent: conflictsData.events.byCountry,
          }
        : undefined,
    [explore, conflictsData],
  );
  const [layerPanel, setLayerPanel] = useState(false);
  // 메인 화면에서 지구본이 스크롤로 화면 밖에 나가면 그리기를 쉰다 (회전 상태·버튼은 그대로)
  const globeCard = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const el = globeCard.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // 레이어 버튼 배지: 이 화면에서 쓸 수 있는 레이어 중 켜진 수
  const layersOn = (flightsAllowed ? (["satellites", "earthquakes", "flights", "conflicts"] as const) : (["satellites", "earthquakes", "conflicts"] as const)).filter(
    (id) => layers.on[id],
  ).length;
  const [pick, setPick] = useState<LayerPick | null>(null);
  const [help, setHelp] = useState(false); // 단축키 안내 (/ 키)
  const closeHelp = useCallback(() => setHelp(false), []);
  const toggleLayer = (id: LayerId, value: boolean) => {
    layers.toggle(id, value);
    const pickLayer: Record<LayerPick["kind"], LayerId> = { quake: "earthquakes", satellite: "satellites", flight: "flights", conflict: "conflicts", conflictCountry: "conflicts" };
    if (!value && pick && pickLayer[pick.kind] === id) setPick(null);
  };
  // 지구본에서 나라를 누름: 선택(확대)은 그대로. 둘러보기에서 분쟁 레이어에 있는 나라면 분쟁 카드를 오른쪽 아래에 고정한다
  // (휴대폰은 마우스를 올릴 수 없어 말풍선을 못 보므로). 선택이 풀리거나 분쟁 없는 나라면 그 카드를 닫는다
  const onGlobeCountry = useCallback(
    (code: string) => {
      const next = nextSelection(valid, code);
      toggleCountry(code);
      if (!conflictLayer) return;
      const v = next ? conflictLayer.countries.get(next) : undefined;
      const recent = conflictLayer.recent ? (conflictLayer.recent[code] ?? { count: 0, deaths: 0 }) : null;
      setPick((p) => (v && next ? { kind: "conflictCountry", code: next, violence: v, year: conflictLayer.year, recent } : p?.kind === "conflictCountry" ? null : p));
    },
    [valid, toggleCountry, conflictLayer],
  );
  const exitExplore = useCallback(() => {
    setExplore(false); // 회전은 그대로 (메인에서도 돈다)
    setLayerPanel(false);
    setPick(null);
    setHelp(false);
  }, []);
  const toggleAutoRotate = () => {
    const on = !autoRotateOn;
    setAutoRotateOn(on);
    if (on) play(); // 켜면 바로 회전, 끄면 바로 멈춤
    else stop();
  };
  // 단축키: 스페이스바 = 회전 멈춤/시작, S·E·F = 위성·지진·비행기, +/− = 확대·축소, ? = 안내 (회전은 멈추지 않음)
  useGlobeShortcuts(explore && !help, {
    onRotate: () => (rotating ? pause() : play()),
    onLayer: (id) => toggleLayer(id, !layers.on[id]),
    layers: flightsAllowed ? ["satellites", "earthquakes", "flights", "conflicts"] : ["satellites", "earthquakes", "conflicts"],
    onZoom: (dir) => issue({ kind: dir === "in" ? "zoomIn" : "zoomOut" }),
    onHelp: () => setHelp((v) => !v),
  });
  const enterBtn = useRef<HTMLButtonElement>(null);
  const exitBtn = useRef<HTMLButtonElement>(null);
  const wasExploring = useRef(false);
  useEffect(() => {
    if (!explore) {
      if (wasExploring.current) enterBtn.current?.focus();
      wasExploring.current = false;
      return;
    }
    wasExploring.current = true;
    exitBtn.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitExplore();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [explore, exitExplore]);
  // 둘러보기에서 선택한 나라의 말풍선 → 둘러보기를 끝내고 국가 카드를 연다
  const onLabelClick = useCallback(
    (l: GlobeLabel) => {
      if (explore && l.kind === "selected") exitExplore();
      else select(l.code);
    },
    [explore, exitExplore, select],
  );

  // 지구본 이름표: 관심 국가 + 선택한 나라 말풍선(대표 시세)
  const labels = useMemo<GlobeLabel[]>(() => {
    const out: GlobeLabel[] = [];
    if (showLabels)
      for (const code of me.countries)
        if (code !== valid) out.push({ code, kind: "interest", title: countryName(code, lang) });
    if (valid) {
      const q = isMarketCountry(valid) ? quotes?.get(COUNTRY_BENCHMARKS[valid][0]) : undefined;
      out.push({
        code: valid,
        kind: "selected",
        title: countryName(valid, lang),
        subtitle: !isMarketCountry(valid)
          ? t("시장 정보 준비 중", "Market data coming soon")
          : q?.latest
            ? `${quoteLabel(q, lang)} ${fmtPrice(q, q.latest.close, lang)} ${q.latest.changePct != null ? `${q.latest.changePct > 0 ? "▲" : q.latest.changePct < 0 ? "▼" : ""}${Math.abs(q.latest.changePct).toFixed(2)}%` : ""}`
            : q?.error
              ? t("시세를 불러오지 못함", "Couldn't load prices")
              : t("시세 불러오는 중", "Loading prices"),
        action: explore ? t("자세히 보기", "View details") : undefined,
      });
    }
    return out;
  }, [me.countries, valid, quotes, showLabels, explore, t, lang]);

  const ctl = `grid ${explore ? "h-9 w-9" : "h-10 w-10"} place-items-center rounded-xl text-white/90 hover:bg-white/15`;

  return (
    <div className="grid gap-4 xl:grid-cols-[272px_minmax(0,1fr)_280px]">
      {/* ── 가운데: 지구본 카드 (둘러보기 중에는 브라우저 창 전체) ── */}
      <section aria-label={t("지구본", "Globe")} data-auto-rotate={rotating ? "on" : "off"} className="xl:order-2">
        <div
          ref={globeCard}
          onPointerMove={explore ? hint.onPointerMove : undefined}
          className={
            explore
              ? "fixed inset-0 z-[60] overflow-hidden bg-space"
              : "relative h-[min(68dvh,640px)] overflow-hidden rounded-3xl bg-space shadow-panel xl:h-[calc(100dvh-var(--header-h)-40px)] xl:min-h-[600px]"
          }
        >
          {/* 오른쪽 여백은 애니메이션하지 않는다: right 값을 움직이면 지구본 캔버스가 매 프레임 다시 그려진다 */}
          <div className={`absolute inset-y-0 left-0 ${valid && !explore ? "right-0 lg:right-[352px]" : "right-0"}`}>
            {failure ? (
              <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
                <p className="text-base font-bold">{t("지구본을 표시할 수 없습니다", "Can't show the globe")}</p>
                <p className="max-w-sm text-white/75">
                  {failure === "webgl" ? t("이 기기/브라우저에서 WebGL을 사용할 수 없습니다.", "WebGL isn't available on this device or browser.") : failure}{" "}
                  {t("위 검색창으로 나라를 고를 수 있습니다.", "You can still pick a country with the search box above.")}
                </p>
              </div>
            ) : (
              checked && (
                <BriefGlobe
                  selected={valid}
                  supported={SUPPORTED_COUNTRIES}
                  highlighted={me.countries}
                  labels={labels}
                  command={command}
                  autoRotate={rotating}
                  paused={!onScreen && !explore}
                  onSelect={onGlobeCountry}
                  onLabelClick={onLabelClick}
                  onFailure={onFailure}
                  quakes={explore ? layers.quakes.data?.items : undefined}
                  satellites={explore ? layers.satellites.data?.items : undefined}
                  flights={flightLayer}
                  conflicts={conflictLayer}
                  onLayerPick={setPick}
                  selectedSatellite={pick?.kind === "satellite" ? pick.satellite.norad : null}
                  selectedFlight={pick?.kind === "flight" ? pick.flight.id : null}
                />
              )
            )}
            {/* 왼쪽 세로 조작 버튼 (시안). 둘러보기에서는 작고 반투명하게 */}
            <div
              role="toolbar"
              aria-label={t("지구본 조작", "Globe controls")}
              className={`absolute left-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl bg-space/60 p-1 ring-1 ring-white/15 backdrop-blur-md ${
                explore ? "opacity-55 transition-opacity hover:opacity-100 focus-within:opacity-100" : ""
              }`}
            >
              <button className={ctl} aria-label={t("처음 위치로", "Reset view")} title={t("처음 위치로", "Reset view")} onClick={() => (valid ? close() : issue({ kind: "reset" }))}>
                <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <circle cx="12" cy="12" r="7" />
                  <circle cx="12" cy="12" r="2.5" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>
              </button>
              <button className={ctl} aria-label={t("확대", "Zoom in")} onClick={() => issue({ kind: "zoomIn" })}>
                <span aria-hidden className="text-xl leading-none">＋</span>
              </button>
              <button className={ctl} aria-label={t("축소", "Zoom out")} onClick={() => issue({ kind: "zoomOut" })}>
                <span aria-hidden className="text-xl leading-none">－</span>
              </button>
              <ToolbarDivider />
              <button className={`${ctl} ${showLabels ? "" : "opacity-50"}`} aria-pressed={showLabels} aria-label={t("관심 국가 이름표 표시", "Show watched country labels")} title={t("관심 국가 이름표", "Watched country labels")} onClick={() => setShowLabels((v) => !v)}>
                <TagIcon />
              </button>
              {explore && (
                // 재미 레이어(위성·지진·비행기) 켜기/끄기와 둘러보기 설정 — 둘러보기 전용
                <button
                  className={`${ctl} relative ${layerPanel ? "bg-white/15" : ""}`}
                  // 켜진 수는 이름에 함께 (배지는 화면 읽기 프로그램에 안 읽힘)
                  aria-label={layersOn ? t(`지구본 레이어 (${layersOn}개 켜짐)`, `Globe layers (${layersOn} on)`) : t("지구본 레이어", "Globe layers")}
                  aria-expanded={layerPanel}
                  title={t(`레이어 (${layersOn}개 켜짐)`, `Layers (${layersOn} on)`)}
                  onClick={() => setLayerPanel((v) => !v)}
                >
                  <LayersIcon />
                  <LayerCountBadge count={layersOn} />
                </button>
              )}
              <ToolbarDivider />
              {/* 회전 버튼 (메인·둘러보기): 지금 회전 상태를 그대로 보여준다(조작으로 멈추면 ▶로 바뀜). 스페이스바는 둘러보기에서만 */}
              <button
                  className={ctl}
                  aria-pressed={rotating}
                  aria-label={t("지구본 회전", "Rotate globe")}
                  aria-keyshortcuts={explore ? "Space" : undefined}
                  title={
                    rotating
                      ? t(explore ? "회전 멈추기 (스페이스바)" : "회전 멈추기", explore ? "Stop rotating (Space)" : "Stop rotating")
                      : t(explore ? "지금 회전하기 (스페이스바)" : "회전하기", explore ? "Rotate now (Space)" : "Rotate")
                  }
                  onClick={() => (rotating ? pause() : play())}
                >
                  {rotating ? (
                    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                      <rect x="6.5" y="5" width="4" height="14" rx="1" />
                      <rect x="13.5" y="5" width="4" height="14" rx="1" />
                    </svg>
                  ) : (
                    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                      <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" />
                    </svg>
                  )}
              </button>
              {!explore && (
                <button ref={enterBtn} className={ctl} aria-label={t("전체 화면으로 둘러보기", "Explore in full screen")} title={t("전체 화면으로 둘러보기", "Explore in full screen")} onClick={enterExplore}>
                  <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  </svg>
                </button>
              )}
            </div>
            {explore ? (
              <div className="absolute right-4 top-4 flex items-center gap-2">
              <ShortcutHelpButton onClick={() => setHelp(true)} />
              <button
                ref={exitBtn}
                onClick={exitExplore}
                aria-label={t("둘러보기 끝내기", "Exit full screen")}
                title={t("둘러보기 끝내기 (Esc)", "Exit full screen (Esc)")}
                className="flex h-10 items-center gap-2 rounded-full bg-space/60 px-4 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md hover:bg-white/15"
              >
                <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
                {t("나가기", "Exit")}
                <kbd className="hidden rounded bg-white/15 px-1.5 text-[11px] font-medium text-white/80 sm:inline">Esc</kbd>
              </button>
              </div>
            ) : (
              /* 아래 이슈 띠 (시안): 최신 기사 */
              <IssueTicker items={latest.items} />
            )}
            {explore && layerPanel && (
              <LayerPanel
                on={layers.on}
                onToggle={toggleLayer}
                onClose={() => setLayerPanel(false)}
                flightsAllowed={flightsAllowed}
                signedIn={me.signedIn}
                autoRotate={{ on: autoRotateOn, onToggle: toggleAutoRotate }}
              />
            )}
            {explore && <ShortcutHelp open={help} onClose={closeHelp} flights={flightsAllowed} conflicts />}
            {explore && (
              // 좁은 화면: 레이어 패널(아래쪽 시트)이 열려 있는 동안은 정보 칸을 숨긴다 (겹침)
              <div className={`${LAYER_INFO_STACK} ${layerPanel ? "max-sm:hidden" : ""}`}>
                {pick && <LayerPickCard pick={pick} onClose={() => setPick(null)} />}
                <LayerStatus on={layers.on} quakes={layers.quakes} satellites={layers.satellites} flights={layers.flights} flightsAllowed={flightsAllowed} conflicts={layers.conflicts} />
              </div>
            )}
            {!valid && (
              <p
                className={`pointer-events-none absolute left-1/2 ${explore ? `top-[4.5rem] transition-opacity duration-500 sm:top-4 ${hint.shown ? "opacity-100" : "opacity-0"}` : "top-4"} -translate-x-1/2 rounded-full bg-space/65 px-4 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md`}>
                {explore ? (
                  <>
                    {t("드래그로 둘러보고, 나라를 누르면 확대됩니다", "Drag to look around. Tap a country to zoom in.")}
                    {/* 단축키 안내는 키보드가 있는 넓은 화면에서만 */}
                    <span className="hidden md:inline">{t(" · 단축키는 / 키", " · Press / for shortcuts")}</span>
                  </>
                ) : (
                  t("지구본에서 나라를 누르면 국가 정보가 열립니다", "Tap a country on the globe to see its details")
                )}
              </p>
            )}
          </div>

          {/* 국가 카드: 넓은 화면은 지구본 카드 안 오른쪽, 좁은 화면은 아래 (둘러보기 중에는 숨김) */}
          {valid && wide && !explore && (
            <div className="absolute bottom-3 right-3 top-3 w-[340px]">
              <CountryCard key={valid} code={valid} tab={tab} onTab={(next) => setQuery({ tab: next })} onClose={close} quotes={quotes} />
            </div>
          )}
        </div>
        {valid && !wide && !explore && (
          <div className="mt-4">
            <CountryCard key={valid} code={valid} tab={tab} onTab={(next) => setQuery({ tab: next })} onClose={close} quotes={quotes} />
          </div>
        )}
      </section>

      {/* ── 왼쪽: 오늘의 글로벌 뉴스 ── */}
      <aside aria-label={t("오늘의 글로벌 뉴스", "Today's global news")} className="rounded-3xl bg-white p-5 shadow-card xl:order-1">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{t("오늘의 글로벌 뉴스", "Today's global news")}</h2>
          <Link href="/news" className="text-xs font-semibold text-accent">
            {t("더보기", "More")}
          </Link>
        </div>
        <div className="mt-3">
          <CategoryChips value={newsCategory} onChange={setNewsCategory} />
        </div>
        <div className="mt-3">
          <NewsListState items={news.items} error={news.error} onRetry={news.reload}
            empty={t(
              "실제 해외 기사 수집과 AI 분석이 연결되면 오늘의 주요 뉴스가 분야별로 표시됩니다.",
              "Today's top news will appear here by topic once live article collection and AI analysis are connected.",
            )}
          />
        </div>
      </aside>

      {/* ── 오른쪽: AI 브리핑 · 시장 · 관심 국가 · 관심 종목 ── */}
      <aside aria-label={t("브리핑과 시장", "Briefing and markets")} className="space-y-4 xl:order-3">
        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-accent-2-soft text-accent-2">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                  <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
                </svg>
              </span>
              {t("AI 브리핑", "AI briefing")}
            </h2>
            <span className="text-xs text-muted">{t("업데이트 전", "Not updated yet")}</span>
          </div>
          <div className="mt-3 flex gap-1.5">
            {[t("핵심 요약", "Key points"), t("주요 이슈", "Top issues"), t("시장 전망", "Market outlook")].map((c, i) => (
              <span key={c} className={`rounded-full px-3 py-1 text-xs font-semibold ${i === 0 ? "bg-accent text-white" : "bg-soft text-ink-2"}`}>
                {c}
              </span>
            ))}
          </div>
          <Pending className="mt-3" title={t("AI 브리핑 준비 중", "AI briefing coming soon")}>
            {t("실제 뉴스와 AI 분석이 연결되면 오늘의 핵심 요약이 표시됩니다.", "Today's key points will appear here once live news and AI analysis are connected.")}
          </Pending>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{t("시장", "Markets")}</h2>
            <Link href="/market" className="text-xs font-semibold text-accent">
              {t("전체 보기", "View all")}
            </Link>
          </div>
          {error ? (
            <p className="mt-3 text-sm text-bad">{t("시세를 불러오지 못했습니다", "Couldn't load prices")}: {error}</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <MarketTile q={quotes?.get("KOSPI")} label="KOSPI" href={stockHref("KOSPI")} />
              <MarketTile q={quotes?.get("FX:USDKRW")} label="USD/KRW" href={stockHref("FX:USDKRW")} />
              <MarketTile q={quotes?.get("KOSDAQ")} label="KOSDAQ" href={stockHref("KOSDAQ")} />
              <MarketTile q={quotes?.get("US:SPY")} label="S&P 500 (SPY)" href={stockHref("US:SPY")} />
              <MarketTile q={quotes?.get("US:QQQ")} label={t("나스닥 100 (QQQ)", "Nasdaq 100 (QQQ)")} href={stockHref("US:QQQ")} />
              <div className="flex flex-col justify-center rounded-xl bg-soft p-3 text-[11px] leading-relaxed text-muted">
                <span className="font-semibold text-ink-2">{t("일별 종가 기준", "Daily closing prices")}</span>
                <span>{t("한국 KRX", "Korea: KRX")}</span>
                <span>{t("미국 Alpha Vantage", "US: Alpha Vantage")}</span>
                {avUsage && <span>{t(`AV 오늘 ${avUsage.count}/${avUsage.limit}회`, `AV today ${avUsage.count}/${avUsage.limit}`)}</span>}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{t("관심 국가", "Watched countries")}</h2>
            <Link href="/interests" className="text-xs font-semibold text-accent">
              {t("관리", "Manage")}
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
                  <span className="w-full truncate text-center">{countryName(code, lang)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {t(
                `지구본에서 나라를 고른 뒤 국가 카드의 “☆ 관심 국가”를 누르면 여기와 지구본에 표시됩니다${me.signedIn ? "" : " (로그인 필요)"}.`,
                `Pick a country on the globe and tap “☆ Watchlist” on its card to show it here and on the globe${me.signedIn ? "" : " (log in required)"}.`,
              )}
            </p>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">{t("관심 종목", "Watched stocks")}</h2>
            <Link href="/interests" className="text-xs font-semibold text-accent">
              {t("관리", "Manage")}
            </Link>
          </div>
          {me.stocks.length ? (
            <ul className="mt-1 divide-y divide-line">
              {me.stocks.slice(0, 6).map((id) => (
                <StockRow key={id} id={id} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {t(
                `종목을 검색해 상세 화면이나 검색 결과의 ☆를 누르면 추가됩니다${me.signedIn ? "" : " (로그인 필요)"}.`,
                `Search for a stock and tap ☆ on its page or in the results to add it${me.signedIn ? "" : " (log in required)"}.`,
              )}
            </p>
          )}
          {me.stocks.length > 6 && (
            <p className="mt-1 text-xs text-muted">
              {t(`외 ${me.stocks.length - 6}개는 관리 화면에서 볼 수 있습니다`, `${me.stocks.length - 6} more on the Manage page`)}
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}
