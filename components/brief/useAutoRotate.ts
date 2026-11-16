"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** 사용자가 직접 조작한 것으로 보는 입력. 마우스 이동(hover)은 조작으로 치지 않는다. */
const INPUTS = ["pointerdown", "wheel", "keydown", "touchstart"] as const;

/**
 * 이 속성이 붙은 요소에서 온 입력은 "지구본 조작으로 멈춤"으로 치지 않는다: 회전 버튼(직접 상태를 바꿈),
 * 레이어 버튼·패널·상태·정보 카드(재미 요소를 고르는 동안에도 계속 돌게).
 */
const ROTATION_CONTROL_ATTR = "data-rotation-control";

/**
 * 지구본 회전 상태 하나를 둘러보기 화면 전체가 같이 쓴다.
 * - `play()`/`pause()`: 회전 버튼. 누르는 즉시 회전·멈춤.
 * - 회전 중 사용자 입력 → 멈춤(버튼도 같이 바뀜).
 * - `autoResume`이면 멈춘 뒤 `idleMs` 동안 입력이 없을 때 다시 회전.
 * - `active`가 false면(둘러보기 밖) 늘 멈춤.
 */
export function useAutoRotate(active: boolean, autoResume: boolean, idleMs: number) {
  const [rotating, setRotating] = useState(false);
  const timer = useRef(0);

  const clearTimer = () => window.clearTimeout(timer.current);
  const scheduleResume = useCallback(() => {
    window.clearTimeout(timer.current);
    if (autoResume) timer.current = window.setTimeout(() => setRotating(true), idleMs);
  }, [autoResume, idleMs]);

  const play = useCallback(() => {
    clearTimer();
    setRotating(true);
  }, []);
  const pause = useCallback(() => {
    setRotating(false);
    scheduleResume();
  }, [scheduleResume]);
  const stop = useCallback(() => {
    clearTimer();
    setRotating(false);
  }, []);

  useEffect(() => {
    if (!active) return;
    const onInput = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(`[${ROTATION_CONTROL_ATTR}]`)) return;
      setRotating(false);
      scheduleResume();
    };
    for (const e of INPUTS) window.addEventListener(e, onInput, { capture: true, passive: true });
    return () => {
      clearTimer();
      for (const e of INPUTS) window.removeEventListener(e, onInput, { capture: true });
    };
  }, [active, scheduleResume]);

  return { rotating: active && rotating, play, pause, stop };
}
