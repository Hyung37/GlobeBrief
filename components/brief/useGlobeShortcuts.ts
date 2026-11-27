"use client";
// 둘러보기 단축키: 스페이스바 = 회전 멈춤/시작, S·E·F·C = 위성·지진·비행기·분쟁 지역 켜기/끄기, +/− = 확대·축소, / (또는 ?) = 단축키 안내.
// 단축키로는 회전이 멈추지 않는다(멈춤은 지구본 마우스 왼쪽 클릭·한 손가락 끌기만, useAutoRotate).
import { useEffect, useRef } from "react";
import type { LayerId } from "./useGlobeLayers";

/** 레이어 단축키. 한글 입력 상태에서도 같은 자리 글쇠로 동작하도록 `code`(글쇠 위치)로 비교한다 */
export const LAYER_KEYS: Record<LayerId, { code: string; label: string }> = {
  satellites: { code: "KeyS", label: "S" },
  earthquakes: { code: "KeyE", label: "E" },
  flights: { code: "KeyF", label: "F" },
  conflicts: { code: "KeyC", label: "C" },
};
const ZOOM_IN = ["Equal", "NumpadAdd"];
const ZOOM_OUT = ["Minus", "NumpadSubtract"];

/** 글자를 입력하거나 값을 고르는 곳에서는 단축키를 쓰지 않는다 */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest("textarea, select")) return true;
  return target instanceof HTMLInputElement && !isToggle(target);
}
/** 체크박스·라디오: 글자 단축키는 쓰되, 스페이스바는 켜고 끄는 기본 동작을 남긴다 */
const isToggle = (target: EventTarget | null) => target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio");

export interface GlobeShortcutHandlers {
  onRotate(): void;
  onLayer(id: LayerId): void;
  /** 이 화면에서 쓸 수 있는 레이어 (비회원은 비행기 없음) */
  layers: LayerId[];
  onZoom(dir: "in" | "out"): void;
  onHelp(): void;
}

export function useGlobeShortcuts(active: boolean, handlers: GlobeShortcutHandlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e.target)) return;
      const h = ref.current;
      if (e.code === "Space") {
        if (isToggle(e.target)) return;
        e.preventDefault(); // 화면 스크롤·포커스된 버튼 누름 대신 회전 조작
        if (!e.repeat) h.onRotate();
        return;
      }
      // 확대·축소는 누르고 있으면 계속 (+는 Shift와 함께 눌러도 됨)
      if (ZOOM_IN.includes(e.code) || ZOOM_OUT.includes(e.code)) {
        e.preventDefault();
        h.onZoom(ZOOM_IN.includes(e.code) ? "in" : "out");
        return;
      }
      // `/` (Shift 없이) 또는 `?` — 같은 글쇠라 한글 입력 상태에서도 code로 비교
      if (e.code === "Slash" || e.key === "?" || e.key === "/") {
        e.preventDefault();
        if (!e.repeat) h.onHelp();
        return;
      }
      if (e.shiftKey || e.repeat) return;
      const id = h.layers.find((l) => LAYER_KEYS[l].code === e.code);
      if (id) {
        e.preventDefault();
        h.onLayer(id);
      }
    };
    // 포커스된 버튼은 스페이스바를 뗄 때 눌리므로(브라우저마다 다름) 떼는 쪽도 막는다
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target) && !isToggle(e.target)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [active]);
}
