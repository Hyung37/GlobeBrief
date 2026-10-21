"use client";
import { useCallback, useEffect, useState } from "react";
import type { ApiMeta } from "../contracts/domain";
import { apiFetch, ApiClientError, isAbort } from "./api";

export type AsyncState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: ApiClientError }
  | { status: "ok"; data: T };

function toClientError(e: unknown): ApiClientError {
  return e instanceof ApiClientError ? e : new ApiClientError(0, "ERR", e instanceof Error ? e.message : String(e), true);
}

/**
 * Runs `load` whenever `key` changes. Results are tagged with the key that produced them, so a
 * late response for an old key (e.g. country A after switching to B) is never shown (SC-01).
 */
export function useAsync<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const fullKey = key == null ? null : `${key}#${nonce}`;
  const [res, setRes] = useState<{ key: string; state: AsyncState<T> } | null>(null);

  useEffect(() => {
    if (fullKey == null) return;
    const ctl = new AbortController();
    load(ctl.signal)
      .then((data) => setRes({ key: fullKey, state: { status: "ok", data } }))
      .catch((e) => {
        if (!isAbort(e)) setRes({ key: fullKey, state: { status: "error", error: toClientError(e) } });
      });
    return () => ctl.abort();
    // `load` is expected to be derived from `key`; re-running on identity changes would refetch every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const state: AsyncState<T> =
    fullKey == null ? { status: "idle" } : res && res.key === fullKey ? res.state : { status: "loading" };
  return { state, reload };
}

export function useApi<T>(url: string | null) {
  return useAsync<{ data: T; meta: ApiMeta }>(url, (signal) => apiFetch<T>(url!, { signal }));
}
