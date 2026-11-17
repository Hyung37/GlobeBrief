import { chromium } from "playwright";
const [out, only] = process.argv.slice(2);
const base = "http://localhost:3000";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 896 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(base + "/login");
await page.getByLabel("아이디").fill(process.env.TEST_USER_A_USERNAME);
await page.getByLabel("비밀번호").fill(process.env.TEST_USER_A_PASSWORD);
await page.getByLabel("비밀번호").press("Enter");
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
const shot = async (name, path, h, extra) => {
  if (only && !only.split(",").includes(name)) return;
  const t = Date.now();
  await page.setViewportSize({ width: 1440, height: h });
  await page.goto(base + path, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(6000);
  if (extra) await extra();
  await page.screenshot({ path: `${out}/${name}.png`, timeout: 120000 });
  console.log("saved", name, Math.round((Date.now() - t) / 1000) + "s");
};
await shot("p4_home", "/", 896);
await shot("p5_article", "/news/df282cb8-5e7a-40a3-86c8-62e622153ae3", 896, async () => {
  await page.screenshot({ path: `${out}/p5_article_full.png`, fullPage: true, timeout: 120000 });
});
await shot("p7_notifications", "/notifications", 735);
await shot("p8_us", "/?country=US", 896, async () => {
  const tab = page.getByRole("tab", { name: /시장/ });
  if (await tab.count()) { await tab.first().click(); await page.waitForTimeout(2500); } else console.log("no market tab");
});
await shot("p9_market", "/market", 744);
await browser.close();
