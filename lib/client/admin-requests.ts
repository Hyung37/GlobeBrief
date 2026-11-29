"use client";
// 관리자: 처리할 아이디·비밀번호 찾기 요청 수 (2026-11-29) — 헤더의 내 계정 버튼·관리자 메뉴에 배지로.
// 관리자 화면에서 요청을 처리하면 refreshAdminRequestCount()로 바로 고친다. 그 밖에는 2분마다(화면이 보일 때만) 다시 센다.
import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "./api";

const POLL_MS = 120_000;
let open = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function refreshAdminRequestCount(): Promise<void> {
  return apiFetch<{ open: number }>("/api/admin/account-requests?count=1")
    .then(({ data }) => {
      open = data.open;
      listeners.forEach((l) => l());
    })
    .catch(() => {}); // 배지는 보조 표시 — 실패하면 이전 값 그대로
}

/** 처리할 요청 수. 관리자가 아니면(enabled=false) 묻지 않고 0 */
export function useAdminRequestCount(enabled: boolean): number {
  const n = useSyncExternalStore(subscribe, () => open, () => 0);
  useEffect(() => {
    if (!enabled) return;
    void refreshAdminRequestCount();
    const visible = () => document.visibilityState === "visible";
    const id = setInterval(() => visible() && void refreshAdminRequestCount(), POLL_MS);
    const onVisible = () => visible() && void refreshAdminRequestCount();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);
  return enabled ? n : 0;
}
