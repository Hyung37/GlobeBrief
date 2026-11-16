"use client";
// 둘러보기 화면의 재미 레이어(위성·지진): 켜기/끄기(브라우저에 기억) + 자료 받기.
// 둘러보기 중이고 켜져 있을 때만 서버에 묻는다.
import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/lib/client/hooks";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";

export type LayerId = "satellites" | "earthquakes";
export type LayerToggles = Record<LayerId, boolean>;

const STORAGE_KEY = "globebrief.layers";
const DEFAULT: LayerToggles = { satellites: false, earthquakes: false };
/** 지진은 서버가 10분마다 새로 받으므로 화면도 10분마다 다시 묻는다 */
const EARTHQUAKE_REFRESH_MS = 10 * 60_000;

function readStored(): LayerToggles {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    return { satellites: v?.satellites === true, earthquakes: v?.earthquakes === true };
  } catch {
    return DEFAULT;
  }
}

export function useGlobeLayers(active: boolean) {
  // 둘러보기 화면은 처음 그릴 때 보이지 않으므로, 저장된 값을 바로 읽어도 서버 화면과 어긋나지 않는다
  const [on, setOn] = useState<LayerToggles>(() => (typeof window === "undefined" ? DEFAULT : readStored()));

  const toggle = useCallback((id: LayerId, value: boolean) => {
    setOn((prev) => {
      const next = { ...prev, [id]: value };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 저장 못 해도 이번 화면에서는 동작한다
      }
      return next;
    });
  }, []);

  const quakes = useLayer<EarthquakesResponse>(active && on.earthquakes, "/api/layers/earthquakes");
  const satellites = useLayer<SatellitesResponse>(active && on.satellites, "/api/layers/satellites");

  const reloadQuakes = quakes.reload;
  useEffect(() => {
    if (!(active && on.earthquakes)) return;
    const id = window.setInterval(reloadQuakes, EARTHQUAKE_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [active, on.earthquakes, reloadQuakes]);

  return { on, toggle, quakes, satellites };
}

export interface LayerState<T> {
  /** 마지막으로 받은 자료 (다시 받는 동안에도 유지해 레이어가 깜빡이지 않게). 꺼져 있으면 null */
  data: T | null;
  loading: boolean;
  error: string | null;
  reload(): void;
}

function useLayer<T>(enabled: boolean, url: string): LayerState<T> {
  const { state, reload } = useApi<T>(enabled ? url : null);
  const [kept, setKept] = useState<T | null>(null);
  if (state.status === "ok" && state.data.data !== kept) setKept(state.data.data);
  return {
    data: enabled ? kept : null,
    loading: enabled && state.status === "loading" && kept === null,
    error: enabled && state.status === "error" ? state.error.message : null,
    reload,
  };
}
