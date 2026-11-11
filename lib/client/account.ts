"use client";
// 로그인 상태 + 관심 국가·관심 종목(워치리스트). 모든 화면이 같은 상태를 본다.
// - 시연 모드(DATA_MODE=demo): 로그인 없이 이 브라우저(localStorage)에만 저장한다 (기존 시연 개인 데이터와 같은 방식).
// - live: Supabase 로그인 세션의 사용자 목록 (/api/me/watchlist). 사용자 ID는 서버가 세션에서만 얻는다.
import { useEffect, useSyncExternalStore } from "react";
import { PUBLIC_DATA_MODE } from "../public-config";
import { MAX_WATCH, toggleWatch, type Watchlist, type WatchKind } from "../watchlist";
import { apiFetch, ApiClientError } from "./api";
import { getSupabaseBrowserClient } from "../supabase/browser";

export { stockCountry } from "../watchlist";
export const MAX_COUNTRIES = MAX_WATCH.country;
export const MAX_STOCKS = MAX_WATCH.stock;

export interface AccountUser {
  /** 화면에 보이는 이름: live는 이메일, 시연은 "시연 사용자" */
  label: string;
  demo: boolean;
}

interface State extends Watchlist {
  status: "loading" | "guest" | "user";
  user: AccountUser | null;
}

const DEMO_KEY = "globebrief.watchlist.v1";
const INITIAL: State = { status: "loading", user: null, countries: [], stocks: [] };
let state: State = INITIAL;
const listeners = new Set<() => void>();
const emit = (s: State) => {
  state = s;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function readDemo(): Watchlist {
  try {
    const v = JSON.parse(localStorage.getItem(DEMO_KEY) ?? "null") as Partial<Watchlist> | null;
    return { countries: Array.isArray(v?.countries) ? v.countries : [], stocks: Array.isArray(v?.stocks) ? v.stocks : [] };
  } catch {
    return { countries: [], stocks: [] };
  }
}
function writeDemo(w: Watchlist) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(w));
  } catch {
    // 저장소를 쓸 수 없는 브라우저: 이번 화면에서만 유지된다
  }
}

let loading: Promise<void> | null = null;
export function refreshAccount(): Promise<void> {
  if (PUBLIC_DATA_MODE === "demo") {
    emit({ status: "user", user: { label: "시연 사용자", demo: true }, ...readDemo() });
    return Promise.resolve();
  }
  loading = (async () => {
    try {
      const { data } = await apiFetch<Watchlist>("/api/me/watchlist");
      const { data: u } = await getSupabaseBrowserClient().auth.getUser();
      emit({ status: "user", user: { label: u.user?.email ?? "내 계정", demo: false }, ...data });
    } catch (e) {
      if (e instanceof ApiClientError && e.status === 401) emit({ ...INITIAL, status: "guest" });
      else emit({ ...state, status: state.user ? "user" : "guest" });
    }
  })();
  return loading;
}

export async function logout() {
  if (PUBLIC_DATA_MODE === "demo") return;
  await getSupabaseBrowserClient().auth.signOut();
  emit({ ...INITIAL, status: "guest" });
}

/** 관심 등록/해제. 화면은 먼저 바꾸고, 서버가 거절하면 되돌린다 */
export async function setInterest(kind: WatchKind, target: string, on: boolean) {
  const key = kind === "country" ? "countries" : "stocks";
  const res = toggleWatch(state[key], target, on, kind);
  if (!res.ok) throw new ApiClientError(409, "WATCH_LIMIT", `${kind === "country" ? "관심 국가" : "관심 종목"}는 최대 ${MAX_WATCH[kind]}개까지 등록할 수 있습니다.`, false);
  const prev = state;
  emit({ ...state, [key]: res.list });
  if (PUBLIC_DATA_MODE === "demo") {
    writeDemo({ countries: state.countries, stocks: state.stocks });
    return;
  }
  try {
    const { data } = await apiFetch<Watchlist>("/api/me/watchlist", { method: "POST", body: JSON.stringify({ kind, target, on }) });
    emit({ ...state, ...data });
  } catch (e) {
    emit(prev);
    throw e;
  }
}

export function useAccount() {
  const s = useSyncExternalStore(subscribe, () => state, () => INITIAL);
  useEffect(() => {
    if (state.status === "loading" && !loading) void refreshAccount();
  }, []);
  return {
    ...s,
    signedIn: s.status === "user",
    hasCountry: (code: string) => s.countries.includes(code),
    hasStock: (id: string) => s.stocks.includes(id),
  };
}

// ── 짧은 안내 메시지 (화면 아래쪽) ──
let toastMsg: string | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const toastListeners = new Set<() => void>();
export function toast(msg: string) {
  toastMsg = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg = null;
    toastListeners.forEach((l) => l());
  }, 2600);
  toastListeners.forEach((l) => l());
}
export function useToast() {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toastMsg,
    () => null,
  );
}
