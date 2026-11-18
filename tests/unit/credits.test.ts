import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DATA_CREDITS, OSS_CREDITS, PYTHON_OSS_CREDITS } from "@/lib/legal/credits";

// 오픈소스 라이선스(MIT·ISC·OFL 등)는 저작권·라이선스 고지를 요구한다. 패키지를 더하고 고지를 빠뜨리지 않게.
const root = path.resolve(import.meta.dirname, "../..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { dependencies: Record<string, string> };

describe("자료 출처·오픈소스 고지 (/credits)", () => {
  it("package.json의 모든 dependencies가 실제 라이선스와 함께 적혀 있다", () => {
    for (const name of Object.keys(pkg.dependencies)) {
      const c = OSS_CREDITS.find((x) => x.name === name);
      expect(c, name).toBeTruthy();
      const meta = JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")) as { license?: string };
      expect(c!.license, name).toBe(meta.license);
    }
  });

  it("AI 서비스 requirements의 실행 패키지가 모두 적혀 있다", () => {
    const req = readFileSync(path.join(root, "services/ai/requirements.txt"), "utf8");
    const names = [...req.split("# test")[0].matchAll(/^([a-zA-Z0-9_.-]+)==/gm)].map((m) => m[1].toLowerCase());
    const listed = PYTHON_OSS_CREDITS.map((c) => c.name.toLowerCase());
    for (const n of names) expect(listed.some((l) => l === n || l.startsWith(`${n} `)), n).toBe(true);
  });

  it("실제로 부르는 외부 자료가 모두 출처에 있다", () => {
    const all = DATA_CREDITS.flatMap((g) => g.items.map((i) => `${i.name} ${i.url}`)).join("\n");
    for (const s of ["연합뉴스", "BBC", "CNBC", "GDELT", "KRX", "Alpha Vantage", "nasdaqtrader", "NASA", "Natural Earth", "USGS", "CelesTrak", "OpenSky", "Anthropic", "Gemini"])
      expect(all, s).toContain(s);
  });
});
