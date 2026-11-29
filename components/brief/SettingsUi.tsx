"use client";
// 내 정보·설정 화면의 공통 모양 (2026-11-29 디자인 정리): 묶음 카드 · 한 줄 설정 · 확인 창.
import type { ReactNode, RefObject } from "react";

export const SETTINGS_ICONS = {
  shield: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3Zm-3 9 2 2 4-4",
  display: "M4 5h16v11H4zM9 20h6M12 16v4",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-11v6m0-9h.01",
  warn: "M12 4 2.5 20h19L12 4Zm0 6v4m0 3h.01",
  eye: "M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a16 16 0 0 1-3 3.9M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 19 12 19c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2",
} as const;

export function SettingsIcon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** 묶음 카드: 아이콘 + 제목, 안은 줄(SettingRow)들이 구분선으로 나뉜다 */
export function SettingsCard({ icon, title, tone = "normal", children, id }: { icon: string; title: string; tone?: "normal" | "danger"; children: ReactNode; id?: string }) {
  const danger = tone === "danger";
  return (
    <section aria-labelledby={id ? `${id}-title` : undefined} id={id} className={`scroll-mt-24 rounded-2xl bg-white px-5 shadow-[var(--shadow-card)] ${danger ? "ring-1 ring-bad/20" : ""}`}>
      <h2 id={id ? `${id}-title` : undefined} className={`flex items-center gap-2 pt-5 pb-1 text-base font-bold ${danger ? "text-bad" : ""}`}>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ${danger ? "bg-bad-soft text-bad" : "bg-accent-soft text-accent"}`}>
          <SettingsIcon d={icon} className="h-4.5 w-4.5" />
        </span>
        {title}
      </h2>
      <div className="divide-y divide-line/70">{children}</div>
    </section>
  );
}

/** 한 줄: 왼쪽 이름·설명, 오른쪽 조작(버튼·선택). 좁은 화면에서는 조작이 아래로 */
export function SettingRow({ title, desc, children, htmlFor }: { title: string; desc?: ReactNode; children?: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-semibold">
            {title}
          </label>
        ) : (
          <p className="text-sm font-semibold">{title}</p>
        )}
        {desc && <div className="mt-0.5 text-xs leading-relaxed text-muted">{desc}</div>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

export const rowButton = "rounded-xl bg-white px-4 py-2 text-sm font-semibold text-ink-2 ring-1 ring-line transition hover:bg-soft";
export const rowSelect = "h-10 min-w-40 rounded-xl bg-soft px-3 text-sm ring-1 ring-line outline-none focus:bg-white focus:ring-2 focus:ring-accent";

/**
 * 확인 창 (네이티브 dialog: 포커스 가둠·Esc 닫기 기본 제공). 바깥(어두운 부분)을 누르면 닫고, 처리 중(busy)에는 닫히지 않는다.
 * 여닫기는 부르는 쪽이 ref로 showModal()/close().
 */
export function SettingsDialog({
  dialogRef,
  titleId,
  busy,
  onClosed,
  children,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  titleId: string;
  busy: boolean;
  onClosed?: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => busy && e.preventDefault()}
      onClose={onClosed}
      onClick={(e) => e.target === e.currentTarget && !busy && dialogRef.current?.close()}
      className="m-auto w-[min(92vw,36rem)] rounded-3xl bg-white p-0 text-ink shadow-panel backdrop:bg-ink/40"
    >
      {children}
    </dialog>
  );
}
