"use client";
// 비회원 첫 화면 (live, 2026-11-18 회원제): 로그인·회원가입 + 그 아래 "둘러보기".
// 둘러보기는 지구본 전체 화면에서 위성·지진과 나라 이름만 본다. 나라 고르기·검색·뉴스·시세·비행기·이름표는 없다
// (서버도 회원 전용 자료를 비회원에게 주지 않는다 — lib/auth/member.ts).
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/providers/AppProvider";
import type { GlobeCommand, LayerPick } from "./BriefGlobe";
import { LoginForm } from "./AuthForms";
import { LAYER_INFO_STACK, LayerPanel, LayerStatus } from "./GlobeLayers";
import { LayerPickCard } from "./PickCards";
import { useFadingHint } from "./useFadingHint";
import { useAutoRotate } from "./useAutoRotate";
import { useGlobeShortcuts } from "./useGlobeShortcuts";
import { ShortcutHelp, ShortcutHelpButton } from "./ShortcutHelp";
import { LayerCountBadge, LayersIcon, ToolbarDivider } from "./globeToolbar";
import { useGlobeLayers, type LayerId } from "./useGlobeLayers";

const BriefGlobe = dynamic(() => import("./BriefGlobe"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 m-auto aspect-square max-h-[60%] animate-pulse rounded-full bg-[radial-gradient(circle,var(--color-globe-hi),var(--color-globe-lo))]" />,
});

/** 비회원이 켤 수 있는 레이어 */
const GUEST_LAYERS: LayerId[] = ["satellites", "earthquakes"];
const NONE: never[] = [];
const noop = () => {};

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function GuestHome() {
  const { t } = useApp();
  const [explore, setExplore] = useState(false);
  const openBtn = useRef<HTMLButtonElement>(null);
  // 둘러보기를 끝내면 키보드 초점을 들어갔던 버튼으로 돌려준다
  const close = useCallback(() => {
    setExplore(false);
    requestAnimationFrame(() => openBtn.current?.focus());
  }, []);
  return (
    <div className="mx-auto max-w-md space-y-4">
      <LoginForm />
      <section aria-labelledby="guest-explore" className="rounded-3xl bg-white p-6 shadow-card sm:p-8">
        <h2 id="guest-explore" className="text-lg font-extrabold">
          {t("로그인 없이 둘러보기", "Explore without logging in")}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t(
            "지구본을 전체 화면으로 돌려 보며 위성·지진과 나라 이름을 볼 수 있습니다. 뉴스·시세·관심 기능은 승인된 회원만 쓸 수 있습니다.",
            "Spin the globe in full screen to see satellites, earthquakes and country names. News, markets and watchlists are for approved members only.",
          )}
        </p>
        <button ref={openBtn} type="button" onClick={() => setExplore(true)} className="mt-4 h-12 w-full rounded-xl bg-space text-sm font-bold text-white transition hover:bg-space/90">
          {t("🌏 지구본 둘러보기", "🌏 Explore the globe")}
        </button>
      </section>
      {explore && <GuestExplore onExit={close} />}
    </div>
  );
}

function GuestExplore({ onExit }: { onExit(): void }) {
  const { t } = useApp();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const [failure, setFailure] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!webglAvailable()) setFailure(tRef.current("이 기기/브라우저에서 WebGL을 사용할 수 없습니다.", "WebGL isn't available on this device or browser."));
      setChecked(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const onFailure = useCallback((r: string) => setFailure(r), []);

  const [command, setCommand] = useState<GlobeCommand | null>(null);
  const issue = (kind: GlobeCommand["kind"]) => setCommand((p) => ({ kind, seq: (p?.seq ?? 0) + 1 }));
  // 들어가자마자 천천히 돈다. 지구본을 마우스 왼쪽 버튼으로 누를 때만 멈추고, 저절로 다시 돌지 않는다(▶·스페이스바로)
  // 들어가자마자 천천히 회전 ("동작 줄이기" 설정이면 멈춘 채로)
  const { rotating, play, pause, stop } = useAutoRotate(true, { initial: true });
  const layers = useGlobeLayers(true, false); // 비행기는 회원 전용 — 받지 않는다
  const on = { ...layers.on, flights: false };
  const [panel, setPanel] = useState(false);
  const [pick, setPick] = useState<LayerPick | null>(null);
  const layersOn = GUEST_LAYERS.filter((id) => on[id]).length; // 레이어 버튼 배지
  // 위쪽 안내 문구: 5초 뒤 흐려지고, 마우스를 위쪽에 올리면 다시 보인다
  const hint = useFadingHint(true);
  const toggle = (id: LayerId, v: boolean) => {
    layers.toggle(id, v);
    if (!v) setPick(null);
  };
  // 단축키: 스페이스바 = 회전 멈춤/시작, S·E = 위성·지진(비행기는 회원 전용이라 없음), +/− = 확대·축소, ? = 안내 (회전은 멈추지 않음)
  const [help, setHelp] = useState(false);
  const closeHelp = useCallback(() => setHelp(false), []);
  useGlobeShortcuts(!help, {
    onRotate: () => (rotating ? pause() : play()),
    onLayer: (id) => toggle(id, !on[id]),
    layers: GUEST_LAYERS,
    onZoom: (dir) => issue(dir === "in" ? "zoomIn" : "zoomOut"),
    onHelp: () => setHelp((v) => !v),
  });

  const exitBtn = useRef<HTMLButtonElement>(null);
  const exit = useCallback(() => {
    stop();
    onExit();
  }, [stop, onExit]);
  useEffect(() => {
    exitBtn.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exit();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [play, exit]);

  const ctl = "grid h-9 w-9 place-items-center rounded-xl text-white/90 hover:bg-white/15";
  return (
    <section aria-label={t("지구본 둘러보기", "Explore the globe")} data-auto-rotate={rotating ? "on" : "off"} className="fixed inset-0 z-[60] overflow-hidden bg-space" onPointerMove={hint.onPointerMove}>
      {failure ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
          <p className="text-base font-bold">{t("지구본을 표시할 수 없습니다", "Can't display the globe")}</p>
          <p className="max-w-sm text-white/75">{failure}</p>
        </div>
      ) : (
        checked && (
          <BriefGlobe
            selected={null}
            supported={NONE}
            highlighted={NONE}
            labels={NONE}
            command={command}
            autoRotate={rotating}
            onSelect={noop}
            onFailure={onFailure}
            quakes={layers.quakes.data?.items}
            satellites={layers.satellites.data?.items}
            onLayerPick={setPick}
            selectedSatellite={pick?.kind === "satellite" ? pick.satellite.norad : null}
          />
        )
      )}
      <div role="toolbar" aria-label={t("지구본 조작", "Globe controls")} className="absolute left-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl bg-space/60 p-1 ring-1 ring-white/15 backdrop-blur-md">
        <button className={ctl} aria-label={t("처음 위치로", "Reset view")} title={t("처음 위치로", "Reset view")} onClick={() => issue("reset")}>
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
        <button className={ctl} aria-label={t("확대", "Zoom in")} onClick={() => issue("zoomIn")}>
          <span aria-hidden className="text-xl leading-none">＋</span>
        </button>
        <button className={ctl} aria-label={t("축소", "Zoom out")} onClick={() => issue("zoomOut")}>
          <span aria-hidden className="text-xl leading-none">－</span>
        </button>
        <ToolbarDivider />
        <button
          className={`${ctl} relative ${panel ? "bg-white/15" : ""}`}
          // 켜진 수는 이름에 함께 (배지는 화면 읽기 프로그램에 안 읽힘)
          aria-label={layersOn ? t(`지구본 레이어 (${layersOn}개 켜짐)`, `Globe layers (${layersOn} on)`) : t("지구본 레이어", "Globe layers")}
          aria-expanded={panel}
          title={t(`레이어 (${layersOn}개 켜짐)`, `Layers (${layersOn} on)`)}
          onClick={() => setPanel((v) => !v)}
        >
          <LayersIcon />
          <LayerCountBadge count={layersOn} />
        </button>
        <ToolbarDivider />
        <button className={ctl} aria-pressed={rotating} aria-label={t("지구본 회전", "Rotate globe")} aria-keyshortcuts="Space" title={rotating ? t("회전 멈추기 (스페이스바)", "Stop rotating (Space)") : t("지금 회전하기 (스페이스바)", "Rotate now (Space)")} onClick={() => (rotating ? pause() : play())}>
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
      </div>
      <div className="absolute right-4 top-4 flex items-center gap-2">
        <ShortcutHelpButton onClick={() => setHelp(true)} />
        <button
          ref={exitBtn}
          onClick={exit}
          aria-label={t("둘러보기 끝내기", "Exit explore")}
          title={t("둘러보기 끝내기 (Esc)", "Exit explore (Esc)")}
          className="flex h-10 items-center gap-2 rounded-full bg-space/60 px-4 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md hover:bg-white/15"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
          {t("나가기", "Exit")}
        </button>
      </div>
      <ShortcutHelp open={help} onClose={closeHelp} flights={false} />
      <p
        className={`pointer-events-none absolute left-1/2 top-[4.5rem] -translate-x-1/2 transition-opacity duration-500 ${hint.shown ? "opacity-100" : "opacity-0"} rounded-full bg-space/65 px-4 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md sm:top-4`}
      >
        {t("드래그로 둘러보세요 · 나라에 마우스를 올리면 이름이 보입니다", "Drag to look around · hover over a country to see its name")}
        <span className="hidden md:inline">{t(" · 단축키는 / 키", " · Press / for shortcuts")}</span>
      </p>
      {panel && <LayerPanel on={on} onToggle={toggle} onClose={() => setPanel(false)} flightsAllowed={false} signedIn={false} only={GUEST_LAYERS} />}
      {/* 좁은 화면: 레이어 패널(아래쪽 시트)이 열려 있는 동안은 정보 칸을 숨긴다 (겹침) */}
      <div className={`${LAYER_INFO_STACK} ${panel ? "max-sm:hidden" : ""}`}>
        {pick && pick.kind !== "flight" && <LayerPickCard pick={pick} onClose={() => setPick(null)} />}
        <LayerStatus on={on} quakes={layers.quakes} satellites={layers.satellites} flights={layers.flights} flightsAllowed={false} />
      </div>
    </section>
  );
}
