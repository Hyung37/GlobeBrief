"use client";
// 비회원 첫 화면 (live, 2026-11-18 회원제): 로그인·회원가입 + 그 아래 "둘러보기".
// 둘러보기는 지구본 전체 화면에서 위성·지진과 나라 이름만 본다. 나라 고르기·검색·뉴스·시세·비행기·이름표는 없다
// (서버도 회원 전용 자료를 비회원에게 주지 않는다 — lib/auth/member.ts).
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GlobeCommand, LayerPick } from "./BriefGlobe";
import { LoginForm } from "./AuthForms";
import { LayerPanel, LayerPickCard, LayerStatus } from "./GlobeLayers";
import { useAutoRotate } from "./useAutoRotate";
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
  const [explore, setExplore] = useState(false);
  const close = useCallback(() => setExplore(false), []);
  return (
    <div className="mx-auto max-w-md space-y-4">
      <LoginForm />
      <section aria-labelledby="guest-explore" className="rounded-3xl bg-white p-6 shadow-card sm:p-8">
        <h2 id="guest-explore" className="text-lg font-extrabold">
          로그인 없이 둘러보기
        </h2>
        <p className="mt-1 text-sm text-muted">지구본을 전체 화면으로 돌려 보며 위성·지진과 나라 이름을 볼 수 있습니다. 뉴스·시세·관심 기능은 승인된 회원만 쓸 수 있습니다.</p>
        <button onClick={() => setExplore(true)} className="mt-4 h-12 w-full rounded-xl bg-space text-sm font-bold text-white transition hover:bg-space/90">
          🌏 지구본 둘러보기
        </button>
      </section>
      {explore && <GuestExplore onExit={close} />}
    </div>
  );
}

function GuestExplore({ onExit }: { onExit(): void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!webglAvailable()) setFailure("이 기기/브라우저에서 WebGL을 사용할 수 없습니다.");
      setChecked(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const onFailure = useCallback((r: string) => setFailure(r), []);

  const [command, setCommand] = useState<GlobeCommand | null>(null);
  const issue = (kind: GlobeCommand["kind"]) => setCommand((p) => ({ kind, seq: (p?.seq ?? 0) + 1 }));
  const { rotating, play, pause, stop } = useAutoRotate(true, true, 30_000);
  const layers = useGlobeLayers(true, false); // 비행기는 회원 전용 — 받지 않는다
  const on = { ...layers.on, flights: false };
  const [panel, setPanel] = useState(false);
  const [pick, setPick] = useState<LayerPick | null>(null);
  const toggle = (id: LayerId, v: boolean) => {
    layers.toggle(id, v);
    if (!v) setPick(null);
  };

  const exitBtn = useRef<HTMLButtonElement>(null);
  const exit = useCallback(() => {
    stop();
    onExit();
  }, [stop, onExit]);
  useEffect(() => {
    play(); // 들어가자마자 천천히 회전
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
    <section aria-label="지구본 둘러보기" data-auto-rotate={rotating ? "on" : "off"} className="fixed inset-0 z-[60] overflow-hidden bg-space">
      {failure ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
          <p className="text-base font-bold">지구본을 표시할 수 없습니다</p>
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
          />
        )
      )}
      <div role="toolbar" aria-label="지구본 조작" className="absolute left-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl bg-space/60 p-1 ring-1 ring-white/15 backdrop-blur-md">
        <button className={ctl} aria-label="처음 위치로" title="처음 위치로" onClick={() => issue("reset")}>
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
        <button className={ctl} aria-label="확대" onClick={() => issue("zoomIn")}>
          <span aria-hidden className="text-xl leading-none">＋</span>
        </button>
        <button className={ctl} aria-label="축소" onClick={() => issue("zoomOut")}>
          <span aria-hidden className="text-xl leading-none">－</span>
        </button>
        <button data-rotation-control="" className={`${ctl} ${panel ? "bg-white/15" : ""}`} aria-label="지구본 레이어" aria-expanded={panel} title="레이어: 위성·지진" onClick={() => setPanel((v) => !v)}>
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
            <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-30 12 12)" />
          </svg>
        </button>
        <button data-rotation-control="" className={ctl} aria-pressed={rotating} aria-label="지구본 회전" title={rotating ? "회전 멈추기" : "지금 회전하기"} onClick={() => (rotating ? pause() : play())}>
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
      <button
        ref={exitBtn}
        onClick={exit}
        aria-label="둘러보기 끝내기"
        title="둘러보기 끝내기 (Esc)"
        className="absolute right-4 top-4 flex items-center gap-2 rounded-full bg-space/60 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md hover:bg-white/15"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
        나가기
      </button>
      <p className="pointer-events-none absolute left-1/2 top-[4.5rem] -translate-x-1/2 rounded-full bg-space/65 px-4 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15 backdrop-blur-md sm:top-4">
        드래그로 둘러보세요 · 나라에 마우스를 올리면 이름이 보입니다
      </p>
      {panel && <LayerPanel on={on} onToggle={toggle} onClose={() => setPanel(false)} flightsAllowed={false} signedIn={false} only={GUEST_LAYERS} />}
      <div className="pointer-events-none absolute inset-x-4 bottom-4 flex flex-col items-start gap-2">
        {pick && pick.kind !== "flight" && <LayerPickCard pick={pick} onClose={() => setPick(null)} />}
        <LayerStatus on={on} quakes={layers.quakes} satellites={layers.satellites} flights={layers.flights} flightsAllowed={false} />
      </div>
    </section>
  );
}
