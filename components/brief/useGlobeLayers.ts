"use client";
// 둘러보기 화면의 재미 레이어(위성·지진·비행기·분쟁 지역): 켜기/끄기(브라우저에 기억) + 자료 받기.
// 둘러보기 중이고 켜져 있을 때만 서버에 묻는다. 비행기는 구독자일 때만 묻는다(서버도 다시 확인).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/providers/AppProvider";
import { useApi } from "@/lib/client/hooks";
import { FLIGHT_REFRESH_SEC, fromTuple, type Flight } from "@/lib/layers/flights";
import type { FlightsResponse } from "@/lib/layers/flights-service";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";
import type { ConflictsResponse } from "@/lib/layers/conflicts-service";

export type LayerId = "satellites" | "earthquakes" | "flights" | "conflicts";
export type LayerToggles = Record<LayerId, boolean>;

const STORAGE_KEY = "globebrief.layers";
const DEFAULT: LayerToggles = { satellites: false, earthquakes: false, flights: false, conflicts: false };
/** 지진은 서버가 10분마다 새로 받으므로 화면도 10분마다 다시 묻는다 */
const EARTHQUAKE_REFRESH_MS = 10 * 60_000;

function readStored(): LayerToggles {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    return { satellites: v?.satellites === true, earthquakes: v?.earthquakes === true, flights: v?.flights === true, conflicts: v?.conflicts === true };
  } catch {
    return DEFAULT;
  }
}

/**
 * `flightsAllowed`: 비행기 레이어를 열어 줄지 (lib/auth/plan.ts canSeeFlights — 구독자 전용이 켜져 있으면 서버가 다시 확인한다)
 * `conflictsAllowed`: 분쟁 지역 레이어를 쓸지 (회원 둘러보기만 — 비회원 둘러보기는 위성·지진만. 서버도 회원인지 다시 확인한다)
 */
export function useGlobeLayers(active: boolean, flightsAllowed: boolean, conflictsAllowed = false) {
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
  // 열려 있지 않으면(구독자 전용인데 구독자가 아님) 켜 둔 기록이 있어도 묻지 않는다 (잠금 표시만)
  const flightsOn = active && on.flights && flightsAllowed;
  const flights = useLayer<FlightsResponse>(flightsOn, "/api/layers/flights");
  const flightItems = flights.data?.items;
  const flightList = useMemo<Flight[] | null>(() => (flightItems ? flightItems.map(fromTuple) : null), [flightItems]);
  // 분쟁 자료는 서버가 12시간마다 새로 받는다 (연간·월간 자료라 화면이 다시 물을 필요 없음)
  const conflicts = useLayer<ConflictsResponse>(active && on.conflicts && conflictsAllowed, "/api/layers/conflicts");

  const reloadQuakes = quakes.reload;
  useEffect(() => {
    if (!(active && on.earthquakes)) return;
    const id = window.setInterval(reloadQuakes, EARTHQUAKE_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [active, on.earthquakes, reloadQuakes]);

  // 비행기: 서버가 다시 받는 주기(15분)마다 다시 묻는다. 그 사이 위치는 화면이 예측한다
  const reloadFlights = flights.reload;
  const flightRefreshMs = (flights.data?.refreshSec ?? FLIGHT_REFRESH_SEC.account) * 1000;
  useEffect(() => {
    if (!flightsOn) return;
    const id = window.setInterval(reloadFlights, flightRefreshMs);
    return () => window.clearInterval(id);
  }, [flightsOn, reloadFlights, flightRefreshMs]);

  return { on, toggle, quakes, satellites, flights, flightList, flightsAllowed, conflicts, conflictsAllowed };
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
  const { errorText } = useApp();
  const [kept, setKept] = useState<T | null>(null);
  if (state.status === "ok" && state.data.data !== kept) setKept(state.data.data);
  return {
    data: enabled ? kept : null,
    loading: enabled && state.status === "loading" && kept === null,
    error: enabled && state.status === "error" ? errorText(state.error, "자료를 받지 못했습니다.", "Couldn't load the data.") : null,
    reload,
  };
}
