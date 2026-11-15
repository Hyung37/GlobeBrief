"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Lang } from "@/lib/contracts/ai";
import type { Preferences } from "@/lib/contracts/domain";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { previewPersonalClient, livePersonalClient, type PersonalClient } from "@/lib/client/personal";
import { ApiClientError } from "@/lib/client/api";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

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
}

const Ctx = createContext<AppState | null>(null);

const POLL_MS = 60_000;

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

  const setPrefs = useCallback(
    async (p: Partial<Preferences>) => {
      setPrefsState((cur) => ({ ...cur, ...p }));
      if (signedIn) setPrefsState(await personal.updatePreferences(p));
    },
    [personal, signedIn],
  );

  const value = useMemo<AppState>(
    () => ({ mode, personal, lang: prefs.display_language, timezone: prefs.timezone, setPrefs, signedIn, unread, refreshUnread }),
    [mode, personal, prefs, setPrefs, signedIn, unread, refreshUnread],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
