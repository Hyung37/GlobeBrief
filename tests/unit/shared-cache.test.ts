import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const unstableCache = vi.fn((...args: [fn: () => Promise<unknown>, key: string[], opts: { revalidate: number }]) => args[0]);
vi.mock("next/cache", () => ({ unstable_cache: unstableCache }));

afterEach(() => {
  vi.unstubAllEnvs();
  unstableCache.mockClear();
});

describe("shared() — 여러 서버가 함께 쓰는 캐시", () => {
  it("Next 서버 안에서는 Next 데이터 캐시(unstable_cache)에 판 붙은 이름·갱신 주기로 맡긴다", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { shared } = await import("@/lib/layers/cache");
    const load = vi.fn(async () => 42);
    const get = shared("layers:test:v1", () => 600, load);
    expect(await get()).toBe(42);
    expect(await get()).toBe(42);
    expect(unstableCache).toHaveBeenCalledTimes(1); // 한 번 만들어 계속 쓴다
    expect(unstableCache.mock.calls[0][1]).toEqual(["layers:test:v1", "fetched-at"]);
    expect(unstableCache.mock.calls[0][2]).toEqual({ revalidate: 600 });
  });
  it("저장된 값이 갱신 주기의 2배보다 오래됐으면(뒤에서 새로 받기가 계속 실패) 직접 불러 실패를 감추지 않는다", async () => {
    // Next는 오래된 값을 주고 뒤에서 새로 받다가 실패하면 오류를 로그에만 남기고 옛 값을 계속 준다 (unstable-cache.js)
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { shared } = await import("@/lib/layers/cache");
    unstableCache.mockImplementationOnce(() => async () => ({ at: Date.now() - 3 * 600_000, value: "old" }));
    const load = vi.fn(async () => {
      throw new Error("upstream down");
    });
    await expect(shared("layers:stale:v1", 600, load)()).rejects.toThrow("upstream down");
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("갱신 주기 2배 안의 오래된 값은 그대로 쓴다 (뒤에서 새로 받는 중)", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    const { shared } = await import("@/lib/layers/cache");
    unstableCache.mockImplementationOnce(() => async () => ({ at: Date.now() - 1.5 * 600_000, value: "recent" }));
    const load = vi.fn(async () => "fresh");
    expect(await shared("layers:recent:v1", 600, load)()).toBe("recent");
    expect(load).not.toHaveBeenCalled();
  });
  it("Next 밖(단위 테스트·스크립트)에서는 그냥 부른다", async () => {
    vi.stubEnv("NEXT_RUNTIME", "");
    const { shared } = await import("@/lib/layers/cache");
    const load = vi.fn(async () => "x");
    expect(await shared("k", 60, load)()).toBe("x");
    expect(unstableCache).not.toHaveBeenCalled();
  });
});
