import { expect, test, type Page } from "@playwright/test";

/** Country search lives in the header (collapsed behind a button on mobile). */
async function searchCountry(page: Page, text: string) {
  const box = page.getByRole("combobox", { name: "국가 · 기업 · 산업 검색" });
  if (!(await box.first().isVisible())) await page.getByRole("button", { name: "검색" }).click();
  await page.getByRole("combobox", { name: "국가 · 기업 · 산업 검색" }).first().fill(text);
  await page.keyboard.press("Enter");
}

test.describe("demo mode", () => {
  test("demo banner is always visible (SC-06)", async ({ page }) => {
    for (const path of ["/", "/feed", "/notifications", "/news/demo-us-chip-controls"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: "예시 데이터" }).first()).toBeVisible();
    }
  });

  test("SC-01: search selects Japan, URL and panel agree, refresh keeps it", async ({ page }) => {
    await page.goto("/");
    await searchCountry(page, "Japan");
    await expect(page).toHaveURL(/country=JP/);
    await expect(page.getByRole("heading", { level: 2, name: /일본/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: /일본/ })).toBeVisible();
    await expect(page.getByText("도요타자동차, 아이치현 전고체 배터리 시험 라인 확대")).toBeVisible();
  });

  test("rapid country switch never shows the previous country's news", async ({ page }) => {
    await page.goto("/?country=KR");
    await page.goto("/?country=JP");
    await expect(page.getByRole("heading", { level: 2, name: /일본/ })).toBeVisible();
    await expect(page.getByText("9월 반도체 수출 20% 증가")).toHaveCount(0);
  });

  test("unsupported country shows explicit state", async ({ page }) => {
    await page.goto("/?country=FR");
    await expect(page.getByText("이 국가는 아직 뉴스 분석을 지원하지 않습니다")).toBeVisible();
  });

  test("without WebGL the globe shows a scoped error and search still works", async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto("/");
    await expect(page.getByText("지구본을 표시할 수 없습니다")).toBeVisible();
    await searchCountry(page, "미국");
    await expect(page.getByRole("heading", { level: 2, name: /미국/ })).toBeVisible();
  });

  test("SC-02 + alerts: follow Samsung → indirect policy article in feed → only new facts notify", async ({ page }) => {
    await page.goto("/interests");
    await page.getByLabel("관심 대상 검색").fill("Samsung Electronics");
    await page.locator("li", { hasText: "삼성전자" }).getByRole("button", { name: "등록" }).click();
    await expect(page.getByRole("heading", { name: /내 관심 대상/ })).toContainText("1/10");

    await page.goto("/feed");
    const policy = page.locator("article", { hasText: "미국, 첨단 메모리 칩 수출 통제 확대" });
    await expect(policy).toBeVisible();
    await expect(policy.getByText("간접 관련").first()).toBeVisible();
    await expect(page.getByText("삼성그룹 계열사들")).toHaveCount(0);

    await page.goto("/notifications");
    await expect(page.getByText("알림이 없습니다")).toBeVisible(); // backfill never alerts
    await page.getByRole("button", { name: /새 기사 1건/ }).click(); // new fact
    await page.getByRole("button", { name: /새 기사 1건/ }).click(); // repeat coverage
    await expect(page.getByText("읽지 않은 알림 1개")).toBeVisible();
    await page.getByRole("button", { name: "모두 읽음" }).click();
    await expect(page.getByText("읽지 않은 알림 0개")).toBeVisible();
    await page.reload();
    await expect(page.getByText("읽지 않은 알림 0개")).toBeVisible();
  });

  test("article detail separates original/translation and shows evidence", async ({ page }) => {
    await page.goto("/news/demo-hyundai-title-only");
    await expect(page.getByText("제목만 기반 분석").first()).toBeVisible();
    await expect(page.getByText(/전체 번역은 제공하지 않습니다/)).toBeVisible();
    await page.goto("/news/demo-us-chip-controls");
    await page.getByRole("button", { name: /원문 \(English\)/ }).click();
    await expect(page.getByText(/^\[SYNTHETIC\] The US Commerce Department/)).toBeVisible();
    await expect(page.getByText("사용한 관계 자료").first()).toBeVisible();
  });

  test("no horizontal overflow", async ({ page }) => {
    for (const path of ["/?country=KR", "/news/demo-kr-us-support", "/interests"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});

test.describe("API contract", () => {
  test("personal API refuses in demo mode; errors use the envelope", async ({ request }) => {
    const r = await request.get("/api/me/interests");
    expect(r.status()).toBe(409);
    expect((await r.json()).error.code).toBe("DEMO_MODE");
    const bad = await request.get("/api/news?country=korea");
    expect(bad.status()).toBe(400);
    const missing = await request.get("/api/news/does-not-exist");
    expect(missing.status()).toBe(404);
    const page1 = await (await request.get("/api/news?limit=5")).json();
    expect(page1.data).toHaveLength(5);
    const page2 = await (await request.get(`/api/news?limit=5&cursor=${page1.meta.next_cursor}`)).json();
    expect(page2.data.map((a: { id: string }) => a.id)).not.toContain(page1.data[4].id);
  });
});

test.describe("design 2026-10-14", () => {
  test("category rail filters and the latest-articles drawer opens from the edge", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /산업·기술/ }).click();
    await expect(page).toHaveURL(/category=technology/);
    await expect(page.getByText(/산업·기술 기사가 있는 국가/)).toBeVisible();
    await page.getByRole("button", { name: /최신 기사/ }).click();
    await expect(page.getByRole("heading", { name: "최신 분석 기사" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "최신 분석 기사" })).toHaveCount(0);
  });

  test("header search opens the docked country panel with news, market strip and close", async ({ page }) => {
    await page.goto("/feed");
    await searchCountry(page, "대한민국");
    await expect(page).toHaveURL(/country=KR/);
    await expect(page.getByRole("heading", { level: 2, name: "대한민국" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "시장 정보" })).toBeVisible();
    await expect(page.getByRole("button", { name: /KOSPI 가격 흐름/ })).toBeVisible();
    await page.getByRole("button", { name: "국가 선택 해제" }).click();
    await expect(page).not.toHaveURL(/country=/);
  });

  test("unread alert surfaces as a banner on the country card", async ({ page }) => {
    await page.goto("/interests?q=삼성전자");
    await page.locator("li", { hasText: "삼성전자" }).getByRole("button", { name: "등록" }).first().click();
    await page.goto("/notifications");
    await page.getByRole("button", { name: /새 기사 1건/ }).click();
    await page.goto("/?country=KR");
    await expect(page.getByText(/삼성전자와 연결된 .*소식이 있어요/)).toBeVisible();
  });
});
