"use client";
// 둘러보기 위쪽 안내 문구: 들어가고 잠시 뒤 흐려지고, 마우스를 화면 위쪽에 올리면 다시 보인다.
import { useCallback, useEffect, useRef, useState } from "react";

/** 안내를 보여 주는 시간 */
export const HINT_MS = 5000;
/** 화면 위쪽 이만큼(px) 안에 마우스가 오면 다시 보인다 */
export const HINT_ZONE_PX = 110;

export function useFadingHint(active: boolean) {
  const [shown, setShown] = useState(true);
  const timer = useRef<number | undefined>(undefined);
  const hideLater = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(false), HINT_MS);
  }, []);
  /** 안내를 다시 보이고 HINT_MS 뒤 흐리게 (둘러보기에 들어갈 때·위쪽에 마우스가 올 때) */
  const poke = useCallback(() => {
    setShown(true);
    hideLater();
  }, [hideLater]);
  useEffect(() => {
    if (!active) return;
    hideLater();
    return () => window.clearTimeout(timer.current);
  }, [active, hideLater]);
  /** 둘러보기 영역의 pointermove에 붙인다: 마우스가 위쪽에 오면 다시 보인다 (손가락 터치는 제외) */
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== "mouse") return;
      if (e.clientY - e.currentTarget.getBoundingClientRect().top < HINT_ZONE_PX) poke();
    },
    [poke],
  );
  return { shown, poke, onPointerMove };
}
