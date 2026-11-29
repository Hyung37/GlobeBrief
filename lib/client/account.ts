"use client";
// 로그인 상태 + 관심 국가·관심 종목(워치리스트). 모든 화면이 같은 상태를 본다.
// 관심 등록은 로그인한 계정에만 저장된다(Supabase, /api/me/watchlist — 사용자 ID는 서버가 세션에서만 얻는다).
// 시연 모드(DATA_MODE=demo)에는 로그인이 없으므로 항상 로그인 전 상태다.
import { useEffect, useSyncExternalStore } from "react";
import type { PublicUser, SignupRequest } from "../auth/rules";
import { PUBLIC_DATA_MODE } from "../public-config";
import { MAX_WATCH, toggleWatch, type Watchlist, type WatchKind } from "../watchlist";
import { apiFetch, ApiClientError, onSessionLost } from "./api";

export { stockCountry } from "../watchlist";
export const MAX_COUNTRIES = MAX_WATCH.country;
export const MAX_STOCKS = MAX_WATCH.stock;

interface State extends Watchlist {
  status: "loading" | "guest" | "user";
  user: PublicUser | null;
}
type Me = { user: PublicUser | null; watchlist: Watchlist | null };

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

function apply(d: Me) {
  emit(d.user ? { status: "user", user: d.user, countries: d.watchlist?.countries ?? [], stocks: d.watchlist?.stocks ?? [] } : { ...INITIAL, status: "guest" });
}

/** 지금 계정 상태 (화면 밖 코드·테스트용 — 화면은 useAccount) */
export const accountSnapshot = (): Readonly<State> => state;

let loading: Promise<void> | null = null;
// 서버가 세션을 끝냈다고 답하면(401 UNAUTHENTICATED) 계정 상태를 다시 확인한다 → 로그인 전 화면으로
onSessionLost(() => {
  if (state.status === "user") void refreshAccount();
});
export function refreshAccount(): Promise<void> {
  if (PUBLIC_DATA_MODE === "demo") {
    emit({ ...INITIAL, status: "guest" });
    return Promise.resolve();
  }
  loading = apiFetch<Me>("/api/auth/me")
    .then(({ data }) => apply(data))
    .catch(() => emit({ ...state, status: state.user ? "user" : "guest" }));
  return loading;
}

/** 로그인. remember: '로그인 상태 유지' (30일, 아니면 12시간 안 쓰면 로그아웃) */
export async function login(username: string, password: string, remember = false) {
  const { data } = await apiFetch<Me>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password, remember }) });
  apply(data);
}

/** 아이디·비밀번호 찾기 요청 (로그인 없이). 서버는 일치 여부와 상관없이 같은 답만 준다 — 결과는 관리자가 학교 이메일로 알려 준다 */
export async function requestAccountHelp(input: { kinds: ("username" | "password")[]; fullName: string; studentId: string; schoolEmail: string; website?: string }) {
  await apiFetch<{ received: true }>("/api/auth/account-request", { method: "POST", body: JSON.stringify(input) });
}

/** 가입 신청: 계정은 관리자 승인 대기로 만들어지고 로그인되지 않는다 (승인 후 로그인) */
export async function signup(input: SignupRequest) {
  await apiFetch<{ pending: true }>("/api/auth/signup", { method: "POST", body: JSON.stringify(input) });
}

export async function logout() {
  await apiFetch("/api/auth/logout", { method: "POST", body: "{}" });
  apply({ user: null, watchlist: null });
}

/** 회원 탈퇴: 현재 비밀번호를 다시 확인한 뒤 계정과 모든 개인 기록을 지운다 (되돌릴 수 없음) */
export async function deleteAccount(password: string) {
  await apiFetch("/api/auth/delete-account", { method: "POST", body: JSON.stringify({ password }) });
  apply({ user: null, watchlist: null });
}

/** 비밀번호 변경: 현재 비밀번호를 다시 확인한 뒤 새 비밀번호로 (로그인 상태는 그대로) */
/** signedIn:false = 비밀번호는 바뀌었지만 이 기기 다시 로그인이 안 됨(다시 로그인해야 함) — 계정 상태도 로그아웃으로 맞춘다 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<{ signedIn: boolean }> {
  const { data } = await apiFetch<{ changed: boolean; signedIn?: boolean }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const signedIn = data.signedIn !== false;
  if (!signedIn) apply({ user: null, watchlist: null });
  // 임시 비밀번호를 바꿨으면 "지금 바꿔 주세요" 배너를 내린다 (서버도 표시를 지웠다)
  else if (state.user?.tempPassword) emit({ ...state, user: { ...state.user, tempPassword: false } });
  return { signedIn };
}

/** 관심 등록/해제 (로그인 필요). 화면은 먼저 바꾸고, 서버가 거절하면 되돌린다 */
export async function setInterest(kind: WatchKind, target: string, on: boolean) {
  if (!state.user) throw new ApiClientError(401, "UNAUTHENTICATED", "로그인이 필요합니다.", false);
  const key = kind === "country" ? "countries" : "stocks";
  const res = toggleWatch(state[key], target, on, kind);
  if (!res.ok) throw new ApiClientError(409, "WATCH_LIMIT", `${kind === "country" ? "관심 국가" : "관심 종목"}는 최대 ${MAX_WATCH[kind]}개까지 등록할 수 있습니다.`, false);
  const prev = state;
  emit({ ...state, [key]: res.list });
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
