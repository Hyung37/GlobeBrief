import "server-only";
// 외부 자료 서버 캐시 (지구본 레이어·시세).
// Vercel은 서버(함수)를 여러 개 띄우고 자주 새로 켜므로 서버 메모리만으로는 "모두가 한 번 받은 결과를 나눠 쓴다"가 성립하지 않는다.
// 그래서 두 층으로 둔다:
//   1) shared(): Next 데이터 캐시(unstable_cache) — 모든 서버·배포가 함께 쓴다. 성공한 결과만 저장된다(던진 오류는 저장 안 됨).
//   2) cached(): 서버 메모리 — 같은 서버 안의 동시 요청을 한 번으로 묶고, 실패하면 잠시 다시 부르지 않는다.
import { unstable_cache } from "next/cache";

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

/** Next 서버 안에서 실행 중인지 (단위 테스트·스크립트에는 Next 데이터 캐시가 없다) */
const inNext = () => !!process.env.NEXT_RUNTIME;

/**
 * 모든 서버가 함께 쓰는 캐시. `key`는 자료 이름과 응답 모양 판(예: "layers:earthquakes:v1") — 응답 모양을 바꾸면 판을 올린다
 * (이 캐시는 새 배포에도 남는다). `revalidateSec`이 지나면 다음 요청은 저장된 값을 받고, 뒤에서 새로 받는다.
 * Next 밖(단위 테스트·스크립트)에서는 그냥 `load`를 부른다.
 */
export function shared<T>(key: string, revalidateSec: number | (() => number), load: () => Promise<T>): () => Promise<T> {
  let fn: (() => Promise<T>) | null = null;
  return () => {
    if (!inNext()) return load();
    fn ??= unstable_cache(load, [key], { revalidate: typeof revalidateSec === "function" ? revalidateSec() : revalidateSec });
    return fn();
  };
}
