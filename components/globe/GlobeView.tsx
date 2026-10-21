"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { GlobeCommand } from "./GlobeCanvas";

const GlobeCanvas = dynamic(() => import("./GlobeCanvas"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 m-auto aspect-square max-h-[60%] animate-pulse rounded-full bg-[radial-gradient(circle,#1e3a5f,#0b1526)]" />,
});

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

interface Props {
  selected: string | null;
  newsCountries: string[];
  highlighted: string[];
  highlightLabel: string | null;
  onSelect(code: string): void;
  command: GlobeCommand | null;
  issue(c: Omit<GlobeCommand, "seq">): void;
  /** Controls stay visible but move out of the way when a side panel is open. */
  dimmed: boolean;
}

export const GLASS = "bg-slate-950/55 text-white ring-1 ring-white/15 backdrop-blur-md";

/**
 * Full-screen space scene with its own failure scope (TRD §10.2): if WebGL is missing or lost,
 * only this layer shows an error; header search and the side panels keep working.
 */
export function GlobeView({ selected, newsCountries, highlighted, highlightLabel, onSelect, command, issue, dimmed }: Props) {
  const [failure, setFailure] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Client-only capability checks; deferred to avoid a hydration mismatch.
    const id = requestAnimationFrame(() => {
      if (!webglAvailable()) setFailure("이 기기/브라우저에서 WebGL을 사용할 수 없습니다.");
      setAutoRotate(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      setChecked(true);
    });
    return () => cancelAnimationFrame(id);
  }, [attempt]);

  // Rotation always pauses while a country is selected so the focused country stays in view
  // (also for deep links, where the selection exists before the globe is ready).
  const rotating = autoRotate && !selected;

  const onFailure = useCallback((r: string) => setFailure(r), []);

  const btn = "grid h-9 min-w-9 place-items-center rounded-lg px-2.5 text-sm font-medium text-white/90 hover:bg-white/15";
  return (
    <section aria-label="지구본" className="absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_center,#0b1730_0%,#02040b_70%)]">
      {failure ? (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
          <p className="text-base font-bold">지구본을 표시할 수 없습니다</p>
          <p className="max-w-sm text-white/75">{failure} 상단 검색이나 왼쪽 분야 메뉴로 같은 뉴스를 볼 수 있습니다.</p>
          <button
            className={`${GLASS} rounded-xl px-4 py-2`}
            onClick={() => {
              setFailure(null);
              setChecked(false);
              setAttempt((a) => a + 1);
            }}
          >
            지구본 다시 시도
          </button>
        </div>
      ) : (
        checked && (
          <GlobeCanvas
            key={attempt}
            selected={selected}
            newsCountries={newsCountries}
            highlighted={highlighted}
            autoRotate={rotating}
            command={command}
            onSelect={onSelect}
            onFailure={onFailure}
          />
        )
      )}

      {!failure && (
        <>
          <div
            role="toolbar"
            aria-label="지구본 조작"
            className={`${GLASS} absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl p-1 transition-opacity md:bottom-6 ${dimmed ? "max-md:hidden" : ""}`}
          >
            <button
              className={`${btn} disabled:opacity-40`}
              aria-pressed={rotating}
              disabled={!!selected}
              title={selected ? "국가를 선택한 동안에는 회전하지 않습니다" : undefined}
              onClick={() => setAutoRotate((v) => !v)}
            >
              {rotating ? "회전 멈춤" : "자동 회전"}
            </button>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-white/20" />
            <button className={btn} aria-label="왼쪽으로 회전" onClick={() => issue({ kind: "rotate", dLng: -25 })}>←</button>
            <button className={btn} aria-label="오른쪽으로 회전" onClick={() => issue({ kind: "rotate", dLng: 25 })}>→</button>
            <button className={btn} aria-label="확대" onClick={() => issue({ kind: "zoomIn" })}>＋</button>
            <button className={btn} aria-label="축소" onClick={() => issue({ kind: "zoomOut" })}>－</button>
            <span aria-hidden className="mx-0.5 h-5 w-px bg-white/20" />
            <button className={btn} onClick={() => issue({ kind: "reset" })}>초기 위치</button>
          </div>
          {/* Mobile shows the legend only when a category tint is active (its meaning must be stated). */}
          <div
            className={`${GLASS} pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-lg px-3 py-1.5 text-xs max-md:top-[calc(var(--header-h)+64px)] max-md:w-max max-md:max-w-[92vw] md:bottom-20 ${highlightLabel ? "block" : "hidden md:block"}`}
          >
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm ring-2 ring-sky-200/80 align-middle" aria-hidden />
            뉴스 분석 지원 국가 ({newsCountries.join(", ")})
            {highlightLabel && (
              <>
                <span className="mx-2 text-white/40">·</span>
                <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm bg-amber-300/70 align-middle" aria-hidden />
                {highlightLabel}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
