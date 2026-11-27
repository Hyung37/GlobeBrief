"use client";
// 둘러보기 단축키 안내 (/ 키(또는 ?) 또는 ⌨ 버튼). 키보드가 있는 넓은 화면에서만 버튼을 보인다.
import { useEffect, useRef } from "react";
import { useApp } from "@/components/providers/AppProvider";

const kbd = "inline-grid min-w-7 place-items-center rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-white";

export function ShortcutHelpButton({ onClick }: { onClick(): void }) {
  const { t } = useApp();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("단축키 보기", "Keyboard shortcuts")}
      aria-keyshortcuts="Slash"
      title={t("단축키 보기 (/)", "Keyboard shortcuts (/)")}
      className="hidden h-10 items-center gap-1.5 rounded-full bg-space/60 px-3.5 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur-md hover:bg-white/15 md:flex"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
      </svg>
      /
    </button>
  );
}

export function ShortcutHelp({ open, onClose, flights, conflicts = false }: { open: boolean; onClose(): void; flights: boolean; conflicts?: boolean }) {
  const { t } = useApp();
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    // Esc는 이 안내만 닫는다 (둘러보기를 끝내지 않음): 다른 Esc 처리보다 먼저 받는다
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      back?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  const rows: [string[], string][] = [
    [[t("스페이스바", "Space")], t("회전 멈춤 / 시작", "Stop / start rotating")],
    [["S"], t("위성 켜기 / 끄기", "Satellites on / off")],
    [["E"], t("지진 켜기 / 끄기", "Earthquakes on / off")],
    ...(flights ? ([[["F"], t("비행기 켜기 / 끄기", "Flights on / off")]] as [string[], string][]) : []),
    ...(conflicts ? ([[["C"], t("분쟁·폭력 켜기 / 끄기", "Conflict & violence on / off")]] as [string[], string][]) : []),
    [["+", "−"], t("확대 / 축소", "Zoom in / out")],
    [["/"], t("이 안내 열기 (? 도 됨)", "Open this list (? also works)")],
    [["Esc"], t("닫기 · 둘러보기 끝내기", "Close · exit explore")],
  ];
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="globe-shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-space/95 p-5 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="globe-shortcuts-title" className="text-base font-bold">
            {t("단축키", "Keyboard shortcuts")}
          </h2>
          <button ref={closeBtn} onClick={onClose} aria-label={t("단축키 안내 닫기", "Close shortcuts")} className="grid h-8 w-8 place-items-center rounded-lg text-white/75 hover:bg-white/15">
            <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([keys, what]) => (
            <div key={what} className="contents">
              <dt className="flex gap-1">
                {keys.map((k) => (
                  <kbd key={k} className={kbd}>
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd className="text-white/85">{what}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-white/70">
          {t(
            "단축키로는 회전이 멈추지 않습니다. 회전은 지구본을 마우스로 누르거나 한 손가락으로 끌 때 멈춥니다.",
            "Shortcuts never stop the rotation. It stops when you click the globe or drag it with one finger.",
          )}
        </p>
      </div>
    </div>
  );
}
