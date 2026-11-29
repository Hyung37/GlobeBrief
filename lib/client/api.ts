"use client";
import type { ApiMeta } from "../contracts/domain";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryable: boolean,
  ) {
    super(message);
  }
}

// 서버가 "로그인이 필요합니다"(UNAUTHENTICATED)로 답하면 알린다 — 세션이 서버에서 끝난 것(오래 안 씀·다른 기기에서 비밀번호 변경 등).
// 계정 상태(lib/client/account.ts)가 듣고 다시 확인해 화면을 로그인 전으로 바꾼다 (2026-11-29 코드 검토: 예전에는 조용히 넘겨
// 아바타·회원 메뉴가 그대로 남았다). 틀린 비밀번호(INVALID_CREDENTIALS) 같은 다른 401은 해당하지 않는다.
const sessionLostListeners = new Set<() => void>();
export function onSessionLost(listener: () => void): () => void {
  sessionLostListeners.add(listener);
  return () => sessionLostListeners.delete(listener);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<{ data: T; meta: ApiMeta }> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      credentials: "same-origin",
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiClientError(0, "NETWORK", "네트워크 연결을 확인하세요.", true);
  }
  if (res.status === 204) return { data: undefined as T, meta: {} as ApiMeta };
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || "error" in body) {
    const err = body?.error ?? { code: "HTTP_" + res.status, message: res.statusText, retryable: res.status >= 500 };
    if (res.status === 401 && err.code === "UNAUTHENTICATED") sessionLostListeners.forEach((l) => l());
    throw new ApiClientError(res.status, err.code, err.message, err.retryable);
  }
  return body;
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
