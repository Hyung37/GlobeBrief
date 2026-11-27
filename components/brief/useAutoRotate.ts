"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * 이 속성이 붙은 요소(지구본 그림 영역)에서 온 조작만 "지구본 조작으로 멈춤"이 된다:
 * - 마우스: 왼쪽 버튼으로 누름
 * - 터치: 한 손가락으로 끌기 (두 손가락 확대·축소는 아님 — 휠과 같게 본다)
 * 휠 확대·축소, 키보드(단축키 포함), 버튼·레이어 패널·정보 카드 조작으로는 멈추지 않는다 (2026-11-19 결정).
 */
export const GLOBE_SURFACE_ATTR = "data-globe-surface";

/** 한 손가락이 이만큼(px) 움직여야 끌기로 본다 — 살짝 닿은 것·두 번째 손가락을 기다리는 사이는 무시 */
const TOUCH_DRAG_PX = 10;

const onSurface = (e: Event) => e.target instanceof Element && e.target.closest(`[${GLOBE_SURFACE_ATTR}]`) !== null;

/** 운영체제의 "동작 줄이기" 설정 (켜져 있으면 처음부터 돌리지 않는다 — 움직이는 화면에 민감한 사용자) */
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const m = window.matchMedia(REDUCED_MOTION);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
};
const reducedNow = () => window.matchMedia(REDUCED_MOTION).matches;

/**
 * 지구본 회전 상태 하나를 화면 전체(메인 + 둘러보기)가 같이 쓴다.
 * - `initial`: 사용자가 아직 정하지 않았을 때 도는지 (메인·비회원 둘러보기: 돈다). 단 "동작 줄이기"면 멈춘 채 시작.
 * - `play()`/`pause()`: 회전 버튼·스페이스바. 누르는 즉시 회전·멈춤 (그 뒤로는 사용자가 정한 대로).
 * - 회전 중 지구본을 직접 조작(위) → 멈춤(버튼도 같이 바뀜). 저절로 다시 돌지 않는다(▶·스페이스바로).
 * - `active`가 false면 늘 멈춤.
 */
export function useAutoRotate(active: boolean, { initial = false }: { initial?: boolean } = {}) {
  const reduced = useSyncExternalStore(subscribeReduced, reducedNow, () => false);
  // null = 아직 사용자가 정하지 않음 → initial을 따른다
  const [choice, setChoice] = useState<boolean | null>(null);
  const rotating = choice ?? (initial && !reduced);

  const play = useCallback(() => setChoice(true), []);
  const pause = useCallback(() => setChoice(false), []);

  useEffect(() => {
    if (!active) return;
    // 지구본 위에 닿아 있는 손가락: 처음 닿은 위치
    const touches = new Map<number, { x: number; y: number }>();
    const onDown = (e: PointerEvent) => {
      if (!onSurface(e)) return;
      if (e.pointerType === "mouse") {
        if (e.button === 0) setChoice(false);
      } else if (e.pointerType === "touch") touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onMove = (e: PointerEvent) => {
      const start = touches.get(e.pointerId);
      if (!start || touches.size !== 1) return; // 두 손가락 이상 = 확대·축소
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= TOUCH_DRAG_PX) setChoice(false);
    };
    const onUp = (e: PointerEvent) => touches.delete(e.pointerId);
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("pointerdown", onDown, opts);
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("pointerup", onUp, opts);
    window.addEventListener("pointercancel", onUp, opts);
    return () => {
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointermove", onMove, { capture: true });
      window.removeEventListener("pointerup", onUp, { capture: true });
      window.removeEventListener("pointercancel", onUp, { capture: true });
    };
  }, [active]);

  return { rotating: active && rotating, play, pause, stop: pause };
}
