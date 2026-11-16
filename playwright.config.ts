import { defineConfig, devices } from "@playwright/test";

/** E2E runs against the demo build: fixtures only, no external calls (TRD §14.2). */
const PORT = 3200;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 780 } } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/status`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // QUOTES_OFFLINE: 시세 화면도 KRX·Alpha Vantage를 부르지 않는다 (.env.local에 키가 있어도 한도를 쓰지 않게)
    // LAYERS_OFFLINE: 지구본 레이어(지진 USGS·위성 CelesTrak)도 외부 호출 없음
    env: { DATA_MODE: "demo", NEXT_PUBLIC_DATA_MODE: "demo", QUOTES_OFFLINE: "1", LAYERS_OFFLINE: "1" },
  },
});
