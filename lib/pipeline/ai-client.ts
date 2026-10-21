import type { AnalyzeRequest } from "../contracts/ai";
import type { FailureKind } from "./retry";

export class AiCallError extends Error {
  constructor(
    public kind: FailureKind,
    public code: string,
    public retryAfterSec: number | null = null,
  ) {
    super(code);
  }
}

/** Worker → services/ai. The response is returned raw; the caller re-validates it (validateAnalysis). */
export async function callAnalyze(
  req: AnalyzeRequest,
  cfg: { url: string; token: string; timeoutMs?: number },
): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? 120_000);
  let res: Response;
  try {
    res = await fetch(new URL("/v1/analyze-article", cfg.url), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
      body: JSON.stringify(req),
      signal: ctl.signal,
    });
  } catch {
    throw new AiCallError("retryable", ctl.signal.aborted ? "AI_TIMEOUT" : "AI_UNREACHABLE");
  } finally {
    clearTimeout(t);
  }
  if (res.ok) return res.json();

  const body = (await res.json().catch(() => null)) as { error?: { code?: string; retryable?: boolean } } | null;
  const code = body?.error?.code ?? `HTTP_${res.status}`;
  const retryAfter = Number(res.headers.get("retry-after")) || null;
  if (code === "AI_DISABLED") throw new AiCallError("disabled", code);
  if (code === "AI_BUDGET_EXCEEDED") throw new AiCallError("budget", code, retryAfter);
  if (res.status === 429) throw new AiCallError("retryable", code, retryAfter);
  if (res.status === 401 || res.status === 422 || res.status === 400) throw new AiCallError("permanent", code);
  throw new AiCallError(body?.error?.retryable === false ? "permanent" : "retryable", code, retryAfter);
}
