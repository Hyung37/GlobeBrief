import { expect, test, type Page } from "@playwright/test";
import { FLIGHTS_SUBSCRIBERS_ONLY } from "../../lib/auth/plan";

/** Header search (desktop: in the bar, mobile: under it). Picks the first hit with Enter. */
async function searchCountry(page: Page, text: string) {
  const box = page.getByRole("combobox", { name: "국가 · 종목 검색" });
  await box.fill(text);
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Enter");
}

const card = (page: Page, name: string) => page.getByRole("region", { name: `${name} 정보` });

/**
 * 지구본(WebGL)을 끈다. 그래픽 카드가 없는 CI·헤드리스에서는 지구본을 CPU로 그려서, 테스트를 동시에 돌리면
 * 화면 갱신이 몇 초씩 밀려 클릭·짧은 안내 문구(2.6초) 확인이 흔들린다. 지구본과 상관없는 테스트에만 쓴다.
 */
async function withoutGlobe(page: Page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return (getContext as (...a: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    } as typeof getContext;
  });
}

test.describe("demo mode (실제 데이터 연결 전: 가상 콘텐츠 없음)", () => {
  test("demo badge is always visible (SC-06)", async ({ page }) => {
    for (const path of ["/", "/feed", "/notifications", "/market", "/news", "/interests", "/login", "/signup"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: "시연 데이터 안내" })).toBeVisible();
    }
  });

  test("SC-01: search selects Japan, URL and card agree, refresh keeps it", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/");
    await searchCountry(page, "Japan");
    await expect(page).toHaveURL(/country=JP/);
    await expect(card(page, "일본").getByRole("heading", { level: 2, name: "일본" })).toBeVisible();
    await card(page, "일본").getByRole("tab", { name: "주요 뉴스" }).click();
    await expect(page).toHaveURL(/tab=news/);
    await page.reload();
    await expect(card(page, "일본").getByRole("tab", { name: "주요 뉴스" })).toHaveAttribute("aria-selected", "true");
    await expect(card(page, "일본").getByText("뉴스 준비 중")).toBeVisible();
  });

  test("no synthetic content anywhere: news, ticker, feed and alerts say 준비 중", async ({ page, request }) => {
    expect((await (await request.get("/api/news?limit=50")).json()).data).toEqual([]);
    expect((await request.get("/api/news/demo-us-chip-controls")).status()).toBe(404);
    expect((await (await request.get("/api/markets?country=KR")).json()).data).toEqual([]);

    await page.goto("/?country=");
    await expect(page.getByRole("complementary", { name: "오늘의 글로벌 뉴스" }).getByText("뉴스 준비 중")).toBeVisible();
    await expect(page.getByText("준비 중입니다")).toBeVisible(); // 지구본 아래 이슈 띠
    await expect(page.getByText(/예시 기사|SYNTHETIC|\[가상\]/)).toHaveCount(0);
    await page.goto("/news");
    await expect(page.getByText("뉴스 준비 중")).toBeVisible();
    await page.goto("/feed");
    await expect(page.getByText("관심 피드 준비 중")).toBeVisible();
    await page.goto("/notifications");
    await expect(page.getByText("알림 준비 중")).toBeVisible();
    await expect(page.getByRole("button", { name: /새 기사 1건/ })).toHaveCount(0);
  });

  test("country without market data shows explicit state", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/?country=FR&tab=news");
    await expect(card(page, "프랑스").getByText("뉴스 준비 중")).toBeVisible();
    await card(page, "프랑스").getByRole("tab", { name: "시장 정보" }).click();
    await expect(card(page, "프랑스").getByText("시장 정보는 한국·미국만 제공합니다")).toBeVisible();
  });

  test("without WebGL the globe shows a scoped error and search still works", async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto("/");
    await expect(page.getByText("지구본을 표시할 수 없습니다")).toBeVisible();
    await searchCountry(page, "미국");
    await expect(card(page, "미국").getByRole("heading", { level: 2, name: "미국" })).toBeVisible();
  });

  test("interests need a login: /interests shows the login prompt, not the catalog", async ({ page }) => {
    await page.goto("/interests");
    await expect(page.getByText("로그인이 필요합니다")).toBeVisible();
    await expect(page.getByLabel("관심 대상 검색")).toHaveCount(0);
    await page.getByRole("main").getByRole("link", { name: "회원가입" }).click();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("no horizontal overflow", async ({ page }) => {
    for (const path of ["/?country=KR", "/interests", "/market", "/news", "/feed", "/signup"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
    }
  });
});

test.describe("API contract", () => {
  test("personal API refuses in demo mode; errors use the envelope", async ({ request }) => {
    const r = await request.get("/api/me/interests");
    expect(r.status()).toBe(409);
    expect((await r.json()).error.code).toBe("DEMO_MODE");
    const me = await (await request.get("/api/auth/me")).json();
    expect(me.data.user).toBeNull();
    for (const path of ["/api/auth/signup", "/api/auth/login"]) {
      const res = await request.post(path, { data: { username: "hong_gd", password: "pass1234", birthDate: "2000-01-01", gender: "unknown" } });
      expect(res.status(), path).toBe(409);
      expect((await res.json()).error.code).toBe("DEMO_MODE");
    }
    const w = await request.get("/api/me/watchlist");
    expect(w.status()).toBe(409);
    expect((await w.json()).error.code).toBe("DEMO_MODE");
    const bad = await request.get("/api/news?country=korea");
    expect(bad.status()).toBe(400);
    const missing = await request.get("/api/news/does-not-exist");
    expect(missing.status()).toBe(404);
  });

  test("quotes: malformed ids are rejected; offline quotes fail loudly instead of inventing values", async ({ request }) => {
    expect((await request.get("/api/quotes/item?id=NYSE:IBM")).status()).toBe(400);
    expect((await request.get("/api/quotes/item?id=KOSPI&days=7")).status()).toBe(400);
    const o = await (await request.get("/api/quotes/overview")).json();
    expect(o.data.items.map((q: { id: string }) => q.id)).toEqual(["KOSPI", "KOSDAQ", "US:SPY", "US:QQQ", "FX:USDKRW"]);
    for (const q of o.data.items) {
      expect(q.latest).toBeNull();
      expect(q.history).toEqual([]);
      expect(q.error.message).toMatch(/QUOTES_OFFLINE/);
    }
  });
});

test.describe("design 2026-11-11 (globe-test)", () => {
  test("home: news category chips switch and still show 준비 중", async ({ page }) => {
    await page.goto("/?country=");
    const news = page.getByRole("complementary", { name: "오늘의 글로벌 뉴스" });
    await news.getByRole("button", { name: "산업·기술" }).click();
    await expect(news.getByRole("button", { name: "산업·기술" })).toHaveAttribute("aria-pressed", "true");
    await expect(news.getByText("뉴스 준비 중")).toBeVisible();
  });

  test("country star before login sends the user to the login page and saves nothing", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/?country=DE");
    await card(page, "독일").getByRole("button", { name: "독일 관심 국가 등록" }).click();
    // 안내 문구는 누르는 즉시 2.6초만 뜬다 → 화면 이동을 기다리기 전에 먼저 확인 (느린 CI에서 놓치지 않게)
    await expect(page.getByText("관심 국가 등록은 로그인 후 사용할 수 있습니다")).toBeVisible();
    await expect(page).toHaveURL(/\/login\?next=/);
    await page.goto("/?country=DE");
    await expect(card(page, "독일").getByRole("button", { name: "독일 관심 국가 등록" })).toHaveAttribute("aria-pressed", "false");
  });

  test("signup form: id·password + required consents; birth date·gender only after the optional consent; submit disabled in demo", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByRole("heading", { level: 1, name: "회원가입" })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("시연 모드에는 로그인이 없습니다");
    await page.getByLabel("아이디").fill("ab");
    await page.getByLabel("아이디").blur();
    await expect(page.getByText(/아이디는 영문 소문자로 시작하는/)).toBeVisible();
    // 회원제: 학교 이메일·이름·학번(관리자 승인용)
    for (const l of ["학교 이메일", "이름", "학번"]) await expect(page.getByLabel(l, { exact: true })).toBeVisible();
    await expect(page.getByText(/관리자가 이름·학번을 확인해 승인하면 로그인/)).toBeVisible();
    for (const t of ["(필수) 이용약관 동의", "(필수) 개인정보 수집·이용 동의", "(필수) 만 14세 이상입니다"]) await expect(page.getByLabel(t)).not.toBeChecked();
    await expect(page.getByLabel("생년월일", { exact: true })).toHaveCount(0); // 선택 동의 전에는 묻지 않는다
    await page.getByLabel("(선택) 생년월일·성별 수집·이용 동의").check();
    await page.getByLabel("생년월일", { exact: true }).fill("2000-01-15");
    await expect(page.getByRole("status", { name: "나이" })).toHaveText(/만 \d+세/);
    for (const g of ["남성", "여성", "알 수 없음"]) await expect(page.getByText(g, { exact: true })).toBeVisible();
    await page.getByText("알 수 없음", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "알 수 없음" })).toBeChecked();
    await page.getByLabel("전체 동의 (선택 항목 포함)").check();
    await expect(page.getByLabel("(필수) 만 14세 이상입니다")).toBeChecked();
    await expect(page.getByRole("button", { name: "가입하기" })).toBeDisabled();
    await page.goto("/login");
    await expect(page.getByLabel("아이디")).toBeVisible();
    await expect(page.getByLabel("비밀번호")).toBeVisible();
    await expect(page.getByRole("button", { name: "로그인" })).toBeDisabled();
  });

  test("legal pages: footer links to terms·privacy·credits on every page; account deletion is refused in demo", async ({ page, request }) => {
    await page.goto("/");
    const legal = page.getByRole("navigation", { name: "약관·정책" });
    for (const [name, href] of [["이용약관", "/terms"], ["개인정보 처리방침", "/privacy"], ["자료 출처·오픈소스", "/credits"]])
      await expect(legal.getByRole("link", { name })).toHaveAttribute("href", href);
    // 클릭 이동은 지구본이 없는 화면에서 (소프트웨어 렌더러에서 지구본 첫 화면이 무거워 전체 실행 때 느려진다)
    await page.goto("/news");
    await page.getByRole("navigation", { name: "약관·정책" }).getByRole("link", { name: "개인정보 처리방침" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "개인정보 처리방침" })).toBeVisible();
    for (const h of ["1. 처리하는 개인정보와 목적", "4. 처리 위탁과 국외 이전", "9. 개인정보 보호책임자"]) await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
    await page.getByRole("navigation", { name: "약관·정책" }).getByRole("link", { name: "이용약관" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "이용약관" })).toBeVisible();
    await expect(page.getByText("투자 권유나 투자 자문이 아닙니다.")).toBeVisible();
    await page.getByRole("navigation", { name: "약관·정책" }).getByRole("link", { name: "자료 출처·오픈소스" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "자료 출처·오픈소스" })).toBeVisible();
    for (const t of ["The OpenSky Network", "USGS Earthquake Hazards Program", "three"]) await expect(page.getByRole("link", { name: t, exact: true })).toBeVisible();
    // 관리자 화면·API: 시연 모드에는 관리자 기능이 없다 (live는 세션의 관리자 역할로만)
    await page.goto("/admin");
    await expect(page.getByText("관리자만 쓸 수 있는 화면입니다")).toBeVisible();
    const adm = await request.get("/api/admin/users");
    expect(adm.status()).toBe(409);
    expect((await adm.json()).error.code).toBe("DEMO_MODE");
    const del = await request.post("/api/auth/delete-account", { data: { password: "x" } });
    expect(del.status()).toBe(409);
    expect((await del.json()).error.code).toBe("DEMO_MODE");
  });

  test("market: tiles say why there is no value instead of showing a number", async ({ page }) => {
    await page.goto("/?country=KR&tab=market");
    await expect(card(page, "대한민국").getByText("코스피")).toBeVisible();
    await expect(card(page, "대한민국").getByText(/QUOTES_OFFLINE/).first()).toBeVisible();
    await page.goto("/market");
    await expect(page.getByRole("heading", { level: 1, name: "시장" })).toBeVisible();
    for (const h of ["환율", "한국", "미국"]) await expect(page.getByRole("heading", { level: 2, name: h })).toBeVisible();
  });

  test("header search from another page opens the country card; close clears the selection", async ({ page }) => {
    await page.goto("/feed");
    await searchCountry(page, "대한민국");
    await expect(page).toHaveURL(/country=KR/);
    await expect(card(page, "대한민국").getByRole("heading", { level: 2, name: "대한민국" })).toBeVisible();
    await card(page, "대한민국").getByRole("button", { name: "국가 카드 닫기" }).click();
    await expect(page).not.toHaveURL(/country=KR/);
    await expect(card(page, "대한민국")).toHaveCount(0);
  });
});

test.describe("globe explore mode (2026-11-16)", () => {
  const globe = (page: Page) => page.getByRole("region", { name: "지구본" });
  const enter = (page: Page) => page.getByRole("button", { name: "전체 화면으로 둘러보기" });
  const exit = (page: Page) => page.getByRole("button", { name: "둘러보기 끝내기" });

  test("start screen: whole globe, no country selected; closing a card goes back to that state", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("지구본에서 나라를 누르면 국가 정보가 열립니다")).toBeVisible();
    await expect(page.getByRole("region", { name: /정보$/ })).toHaveCount(0); // 국가 카드 없음 (예전: 대한민국 자동 선택)
    expect(new URL(page.url()).searchParams.has("country")).toBe(false);
    await searchCountry(page, "대한민국");
    await card(page, "대한민국").getByRole("button", { name: "국가 카드 닫기" }).click();
    await expect(page.getByRole("region", { name: /정보$/ })).toHaveCount(0);
    await expect(page).not.toHaveURL(/country=/); // 닫으면 주소도 시작 화면과 같게
  });

  test("fills the browser window with space; Esc returns to the dashboard with the same country", async ({ page }) => {
    await page.goto("/?country=JP");
    await expect(card(page, "일본")).toBeVisible();
    await enter(page).click();
    await expect(exit(page)).toBeFocused();
    const vp = page.viewportSize()!;
    const box = (await globe(page).locator("> div").first().boundingBox())!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, vp.width, vp.height]);
    await expect(card(page, "일본")).toBeHidden(); // 국가 카드·뉴스 띠는 둘러보기에서 숨김
    await expect(globe(page).getByText("준비 중입니다")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
    await page.keyboard.press("Escape");
    await expect(exit(page)).toHaveCount(0);
    await expect(enter(page)).toBeFocused();
    await expect(card(page, "일본")).toBeVisible();
    await expect(page).toHaveURL(/country=JP/);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  });

  test("auto-rotate starts on entering, stops on input, resumes after 30 s idle, and can be turned off", async ({ page }) => {
    await page.clock.install();
    await page.goto("/?country=");
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "off"); // 대시보드에서는 돌지 않음
    await enter(page).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "on"); // 들어가자마자 회전
    await page.mouse.click(vpCenter(page).x, vpCenter(page).y); // 화면 클릭 → 멈추고 30초 셈
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    // 가짜 시계도 실제 시간만큼 흐르므로(느린 CI에서는 몇 초) 30초 경계 바로 앞을 재지 않고 넉넉히 둔다
    await page.clock.fastForward(20_000);
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await page.clock.fastForward(11_000);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    const toggle = page.getByRole("button", { name: "자동 회전" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await page.clock.fastForward(61_000);
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await toggle.click(); // 다시 켜면 바로 회전
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await exit(page).click();
    await expect(page.getByRole("button", { name: "자동 회전" })).toHaveCount(0); // 대시보드에서는 자동 회전 없음
  });

  test("rotate button starts/stops at once and follows the real state when user input stops the rotation", async ({ page }) => {
    await page.clock.install();
    await page.goto("/?country=");
    const section = globe(page);
    await enter(page).click();
    const spin = page.getByRole("button", { name: "지구본 회전" });
    await expect(spin).toHaveAttribute("aria-pressed", "true"); // 들어가자마자 회전 중 → ⏸
    await spin.click(); // 회전 중에 누르면 멈춤
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await spin.click(); // 멈춘 상태에서 누르면 바로 회전
    await expect(spin).toHaveAttribute("aria-pressed", "true");
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.mouse.click(vpCenter(page).x, vpCenter(page).y); // 내가 조작해서 멈추면 버튼도 ▶로
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await page.clock.fastForward(31_000); // 자동 회전 켜짐: 30초 뒤 다시 회전, 버튼도 ⏸로
    await expect(spin).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "자동 회전" }).click(); // 자동 회전 끔 → 멈춤
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await spin.click(); // 자동 회전이 꺼져 있어도 버튼으로는 바로 회전
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.mouse.click(vpCenter(page).x, vpCenter(page).y);
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await page.clock.fastForward(61_000); // 자동 회전이 꺼져 있으니 다시 돌지 않음
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await expect(spin).toHaveAttribute("aria-pressed", "false");
  });

  test("choosing fun layers does not stop the rotation; touching the globe still does", async ({ page }) => {
    await page.goto("/?country=");
    await enter(page).click();
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    await panel.getByRole("checkbox", { name: /지진/ }).check();
    await panel.getByRole("checkbox", { name: /위성/ }).check();
    await panel.getByRole("checkbox", { name: /위성/ }).uncheck();
    await panel.getByRole("button", { name: "레이어 닫기" }).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "on"); // 고르는 동안에도 계속 회전
    await page.mouse.click(vpCenter(page).x, vpCenter(page).y); // 지구본을 직접 누르면 멈춤
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
  });

  test("fun layers (satellites, earthquakes) exist only in explore; offline failures are shown, not faked; choice is remembered", async ({ page, request }) => {
    const quakes = await request.get("/api/layers/earthquakes");
    expect(quakes.status()).toBe(503);
    expect((await quakes.json()).error.code).toBe("LAYERS_OFFLINE");
    expect((await request.get("/api/layers/satellites")).status()).toBe(503);

    await page.goto("/?country=");
    const layersBtn = page.getByRole("button", { name: "지구본 레이어" });
    await expect(layersBtn).toHaveCount(0); // 대시보드에는 레이어 없음
    await enter(page).click();
    await layersBtn.click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    const sat = panel.getByRole("checkbox", { name: /위성/ });
    const eq = panel.getByRole("checkbox", { name: /지진/ });
    await expect(sat).not.toBeChecked();
    await expect(eq).not.toBeChecked();

    await eq.check();
    const status = page.getByRole("status", { name: "레이어 상태" });
    // 처음 부르는 API는 다른 테스트와 동시에 돌 때 몇 초 걸릴 수 있다
    await expect(status.getByText(/지진 자료를 불러오지 못함/)).toBeVisible({ timeout: 15_000 });
    await expect(status.getByText(/LAYERS_OFFLINE/).first()).toBeVisible();
    await sat.check();
    await expect(status.getByText(/위성 자료를 불러오지 못함/)).toBeVisible();

    await exit(page).click();
    await expect(status).toHaveCount(0); // 둘러보기 밖에서는 레이어 표시 없음
    await page.reload();
    await enter(page).click();
    await expect(status.getByText(/지진 자료를 불러오지 못함/)).toBeVisible(); // 켠 상태 기억
    await layersBtn.click();
    await expect(eq).toBeChecked();
    await eq.uncheck();
    await sat.uncheck();
    await expect(status).toHaveCount(0);
  });

  test("flights are subscriber-only: API refuses without a subscriber session, panel shows a lock and notice, no data is fetched", async ({ page, request }) => {
    test.skip(!FLIGHTS_SUBSCRIBERS_ONLY, "구독자 전용 스위치 임시 해제 중 (lib/auth/plan.ts)");
    // 시연 모드에는 로그인·구독이 없으므로 서버가 항상 거절한다 (외부 호출 전에 거절 — 오프라인 오류가 아님)
    const res = await request.get("/api/layers/flights");
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("SUBSCRIBERS_ONLY");
    expect(res.headers()["cache-control"]).toContain("no-store");

    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("/api/layers/flights") && asked.push(r.url()));
    // 예전에 켜 둔 기록이 있어도 구독자가 아니면 자료를 묻지 않는다
    await page.addInitScript(() => localStorage.setItem("globebrief.layers", JSON.stringify({ flights: true })));
    await page.goto("/?country=");
    await enter(page).click();
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    await expect(panel.getByRole("checkbox", { name: /비행기/ })).toHaveCount(0);
    const locked = panel.getByRole("button", { name: /비행기.*구독자 전용/ });
    await expect(locked).toHaveAttribute("aria-expanded", "false");
    await locked.click();
    await expect(locked).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("note")).toContainText("구독자 전용");
    await expect(panel.getByRole("note")).toContainText("시연 모드");
    await expect(page.getByRole("status", { name: "레이어 상태" })).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test("flights while the subscriber gate is lifted: anyone (no login) can turn it on; offline failure is shown, not faked", async ({ page, request }) => {
    test.skip(FLIGHTS_SUBSCRIBERS_ONLY, "구독자 전용 스위치가 켜져 있음");
    // 로그인 확인 없이 바로 자료를 부른다 (E2E는 LAYERS_OFFLINE=1이라 외부 호출 대신 503)
    const res = await request.get("/api/layers/flights");
    expect(res.status()).toBe(503);
    expect((await res.json()).error.code).toBe("LAYERS_OFFLINE");

    await page.goto("/?country=");
    await enter(page).click();
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    await expect(panel.getByRole("button", { name: /구독자 전용/ })).toHaveCount(0);
    const flights = panel.getByRole("checkbox", { name: /비행기/ });
    await flights.check();
    const status = page.getByRole("status", { name: "레이어 상태" });
    await expect(status.getByText(/비행기 자료를 불러오지 못함/)).toBeVisible({ timeout: 15_000 });
    await expect(status.getByText(/LAYERS_OFFLINE/).first()).toBeVisible();
    await flights.uncheck();
    await expect(status).toHaveCount(0);
  });
});

function vpCenter(page: Page) {
  const vp = page.viewportSize()!;
  return { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2) };
}
