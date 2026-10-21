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
    throw new ApiClientError(res.status, err.code, err.message, err.retryable);
  }
  return body;
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
