/** Job retry policy (TRD §7.2): max 3 attempts, exponential backoff + small jitter, Retry-After respected. */
export const MAX_ATTEMPTS = 3;
const BASE_MS = 60_000;

export type FailureKind = "retryable" | "permanent" | "budget" | "disabled";

export function nextRetryAt(attempts: number, now: number, retryAfterSec?: number | null, rand = Math.random): number {
  if (retryAfterSec != null && retryAfterSec > 0) return now + retryAfterSec * 1000;
  const backoff = BASE_MS * 2 ** Math.max(0, attempts - 1);
  return now + backoff + Math.floor(rand() * 0.2 * backoff);
}

/** Decide the next job status after a failure. Permanent errors (bad input, unsupported language) never loop. */
export function afterFailure(kind: FailureKind, attempts: number): "retry_wait" | "dead" | "skipped_budget" | "pending" {
  if (kind === "budget") return "skipped_budget";
  if (kind === "disabled") return "pending";
  if (kind === "permanent") return "dead";
  return attempts >= MAX_ATTEMPTS ? "dead" : "retry_wait";
}
