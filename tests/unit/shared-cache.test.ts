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
    expect(unstableCache.mock.calls[0][1]).toEqual(["layers:test:v1"]);
    expect(unstableCache.mock.calls[0][2]).toEqual({ revalidate: 600 });
  });
  it("Next 밖(단위 테스트·스크립트)에서는 그냥 부른다", async () => {
    vi.stubEnv("NEXT_RUNTIME", "");
    const { shared } = await import("@/lib/layers/cache");
    const load = vi.fn(async () => "x");
    expect(await shared("k", 60, load)()).toBe("x");
    expect(unstableCache).not.toHaveBeenCalled();
  });
});
