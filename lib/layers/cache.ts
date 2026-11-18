import "server-only";
// 레이어 자료 서버 캐시: 모든 사용자가 같은 결과를 나눠 써서 사용자가 늘어도 외부 호출 수가 늘지 않는다.

/**
 * 성공한 결과를 `ttl`(ms) 동안 쓰고, 실패하면 `retryAfter`(ms) 동안 같은 오류를 돌려줘 외부 서비스를 두드리지 않는다.
 * `retryAfter`는 오류마다 정할 수도 있다(예: 한도 초과 응답이 알려 준 대기 시간). 동시에 온 요청은 한 번만 부른다.
 */
export function cached<T>(ttl: number | (() => number), retryAfter: number | ((error: unknown) => number), load: () => Promise<T>) {
  let hit: { at: number; value: T } | null = null;
  let miss: { until: number; error: unknown } | null = null;
  let inflight: Promise<T> | null = null;
  const ttlMs = () => (typeof ttl === "function" ? ttl() : ttl);
  return async (): Promise<T> => {
    const now = Date.now();
    if (hit && now - hit.at < ttlMs()) return hit.value;
    if (miss && now < miss.until) throw miss.error;
    inflight ??= load()
      .then((value) => {
        hit = { at: Date.now(), value };
        miss = null;
        return value;
      })
      .catch((error) => {
        miss = { until: Date.now() + (typeof retryAfter === "function" ? retryAfter(error) : retryAfter), error };
        throw error;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  };
}
