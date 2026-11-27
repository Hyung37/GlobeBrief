"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Lang } from "@/lib/contracts/ai";
import type { Preferences } from "@/lib/contracts/domain";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { previewPersonalClient, livePersonalClient, type PersonalClient } from "@/lib/client/personal";
import { ApiClientError } from "@/lib/client/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { errorText as errorTextFor, translator, type Translate } from "@/lib/i18n";
import { toast } from "@/lib/client/account";
import { SESSION_NOTICE_COOKIE } from "@/lib/auth/session-mark";

interface AppState {
  mode: "demo" | "live";
  personal: PersonalClient;
  lang: Lang;
  timezone: string;
  setPrefs(p: Partial<Preferences>): Promise<void>;
  /** live: null until checked; demo: always true (local demo profile, not a login). */
  signedIn: boolean | null;
  unread: number;
  refreshUnread(): void;
  /** 표시 언어로 문장 고르기: t("관심", "Watchlist") */
  t: Translate;
  /** 오류를 표시 언어 문장으로 (lib/i18n.ts errorText) */
  errorText(e: unknown, fallbackKo: string, fallbackEn: string): string;
}

const Ctx = createContext<AppState | null>(null);

const POLL_MS = 60_000;

/** 이 브라우저에서 고른 표시 언어. 로그인 전에도 언어가 유지되게 하는 편의 기능일 뿐, 로그인하면 계정 설정이 우선한다 */
const LANG_KEY = "globebrief.lang";
function storedLang(): Lang | null {
  try {
    const v = window.localStorage.getItem(LANG_KEY);
    return v === "ko" || v === "en" ? v : null;
  } catch {
    return null;
  }
}
function storeLang(l: Lang) {
  try {
    window.localStorage.setItem(LANG_KEY, l);
  } catch {
    // 저장소를 못 쓰면 이번 방문 동안만 적용
  }
}

/**
 * Logged-out visitors have no Supabase session cookie, so skip /api/me/preferences (it would
 * answer 401 and show as a console error). Only a hint: the server still checks the session.
 */
async function hasBrowserSession(mode: "demo" | "live"): Promise<boolean> {
  if (mode === "demo") return true;
  try {
    const { data } = await getSupabaseBrowserClient().auth.getSession();
    return data.session !== null;
  } catch {
    return true; // can't tell → ask the server as before
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const mode = PUBLIC_DATA_MODE;
  const personal = mode === "demo" ? previewPersonalClient : livePersonalClient;
  const [prefs, setPrefsState] = useState<Preferences>({ display_language: "ko", timezone: "Asia/Seoul" });
  const [signedIn, setSignedIn] = useState<boolean | null>(mode === "demo" ? true : null);
  const [unread, setUnread] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const remembered = storedLang();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    if (remembered) setPrefsState((cur) => ({ ...cur, display_language: remembered }));
    hasBrowserSession(mode)
      .then((maybeSignedIn) => {
        if (!maybeSignedIn) {
          if (!cancelled) setSignedIn(false);
          return null;
        }
        return personal.getPreferences();
      })
      .then((p) => {
        if (!p) return;
        if (cancelled) return;
        setPrefsState(p);
        storeLang(p.display_language);
        setSignedIn(true);
      })
      .catch((e) => {
        if (!cancelled && e instanceof ApiClientError && e.status === 401) setSignedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, personal]);

  const refreshUnread = useCallback(() => setTick((t) => t + 1), []);

  // 오래 안 써서 서버(proxy.ts)가 로그아웃시켰으면 한 번 알려 준다 (안내 쿠키는 읽고 바로 지움)
  useEffect(() => {
    if (mode !== "live" || !new RegExp(`(?:^|;\\s*)${SESSION_NOTICE_COOKIE}=idle`).test(document.cookie)) return;
    document.cookie = `${SESSION_NOTICE_COOKIE}=; Max-Age=0; path=/`;
    toast(
      translator(storedLang() ?? "ko")(
        "오랫동안 사용하지 않아 로그아웃했습니다. 다시 로그인해 주세요.",
        "You were logged out after a long time without use. Please log in again.",
      ),
    );
  }, [mode]);

  // Poll for new notifications; pause while the tab is hidden (TRD §1.2).
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      personal
        .listNotifications()
        .then((n) => !cancelled && setUnread(n.unread_count))
        .catch(() => {});
    };
    load();
    const id = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [personal, signedIn, tick]);

  const prefsSeq = useRef(0);
  const setPrefs = useCallback(
    async (p: Partial<Preferences>) => {
      const seq = ++prefsSeq.current;
      setPrefsState((cur) => ({ ...cur, ...p }));
      if (p.display_language) storeLang(p.display_language);
      if (!signedIn) return;
      const saved = await personal.updatePreferences(p);
      // 그 사이 또 바꿨으면(KO→EN→KO를 빠르게) 늦게 온 이 응답으로 최신 선택을 덮지 않는다
      if (seq === prefsSeq.current) setPrefsState(saved);
    },
    [personal, signedIn],
  );

  const lang = prefs.display_language;
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const t = useMemo(() => translator(lang), [lang]);
  const errorText = useCallback((e: unknown, ko: string, en: string) => errorTextFor(e, lang, { ko, en }), [lang]);

  const value = useMemo<AppState>(
    () => ({
      mode,
      personal,
      lang,
      timezone: prefs.timezone,
      setPrefs,
      signedIn,
      unread,
      refreshUnread,
      t,
      errorText,
    }),
    [mode, personal, lang, prefs.timezone, setPrefs, signedIn, unread, refreshUnread, t, errorText],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
