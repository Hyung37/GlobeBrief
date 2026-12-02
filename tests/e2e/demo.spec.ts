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
    for (const path of ["/api/auth/signup", "/api/auth/login", "/api/auth/change-password"]) {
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
  test("news search: title·body search box, big category chips, clear search; demo has no articles so it says no results", async ({ page, request }) => {
    // 검색 문법을 깨는 글자가 와도 서버는 정리해서 받는다 (500 아님)
    expect((await request.get(`/api/news?q=${encodeURIComponent('반도체,(" %_')}`)).status()).toBe(200);
    await withoutGlobe(page);
    await page.goto("/news");
    const search = page.getByRole("search", { name: "뉴스 검색" });
    const box = search.getByRole("searchbox", { name: "뉴스 검색어" });
    await expect(page.getByRole("group", { name: "뉴스 분야" }).getByRole("button", { name: "전체" })).toBeVisible();
    await box.fill("반도체");
    await box.press("Enter");
    await expect(page).toHaveURL(/[?&]q=%EB%B0%98%EB%8F%84%EC%B2%B4/);
    await expect(page.getByText("검색 결과가 없습니다")).toBeVisible(); // 시연 모드에는 기사가 없다 — 가짜 결과 없음
    await page.getByRole("group", { name: "뉴스 분야" }).getByRole("button", { name: "산업·기술" }).click(); // 분야와 함께
    await expect(page).toHaveURL(/q=.*category=technology|category=technology.*q=/);
    await page.getByRole("button", { name: "검색 지우기" }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(box).toHaveValue("");
    await expect(page.getByText("뉴스 준비 중")).toBeVisible();
  });

  test("news AI analysis filter: 전체 · 분석 완료 · 분석 대기 chips, kept in the address with the category; bad value is refused", async ({ page, request }) => {
    expect((await request.get("/api/news?analysis=ready")).status()).toBe(200);
    expect((await request.get("/api/news?analysis=failed")).status()).toBe(400);
    await withoutGlobe(page);
    await page.goto("/news");
    const chips = page.getByRole("group", { name: "AI 분석 상태" });
    await expect(chips.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
    const asked = page.waitForRequest((r) => r.url().includes("/api/news") && r.url().includes("analysis=pending"));
    await chips.getByRole("button", { name: "분석 대기" }).click();
    await asked; // 고른 상태로 서버에 다시 묻는다
    await expect(page).toHaveURL(/[?&]analysis=pending/);
    await expect(chips.getByRole("button", { name: "분석 대기" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("분석을 기다리는 기사가 없습니다")).toBeVisible(); // 시연 모드에는 기사가 없다
    await page.getByRole("group", { name: "뉴스 분야" }).getByRole("button", { name: "사회" }).click(); // 분야와 함께
    await expect(page).toHaveURL(/analysis=pending.*category=society|category=society.*analysis=pending/);
    await chips.getByRole("button", { name: "전체" }).click();
    await expect(page).not.toHaveURL(/[?&]analysis=/);
  });

  test("market: pre-market AI forecast panel on top — experimental label, demo has no records (no fake forecasts)", async ({ page, request }) => {
    const api = await request.get("/api/predictions");
    expect(api.status()).toBe(200);
    expect((await api.json()).data).toEqual([]);
    expect((await request.get("/api/predictions?days=0")).status()).toBe(400);
    await withoutGlobe(page);
    await page.goto("/market");
    const panel = page.getByRole("region", { name: "장 전 AI 예측" });
    await expect(panel).toBeVisible();
    await expect(panel.getByText("실험 기능 · 투자 조언 아님")).toBeVisible();
    await expect(panel.getByText("시연 모드에는 예측 기록이 없습니다")).toBeVisible();
    await expect(panel.getByText(/상승 가능성 \d+%/)).toHaveCount(0);
  });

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
    await expect(page).toHaveURL(/\/login$/); // 돌아갈 화면을 붙이지 않는다 — 로그인 후에는 누구든 메인 화면 (2026-11-28)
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

  // 2026-12-01: 요청 양식(DB 저장) 대신 "관리자에게 연락" 안내만 — 관리자 이메일은 글자로만 보여 준다(메일 쓰기 링크 없음)
  test("forgot ID/password: the login page links to a guide — email the admin (shown as text) with name·student ID·school email; no form, no mail link", async ({ page, request }) => {
    expect((await request.post("/api/auth/account-request", { data: {} })).status()).toBe(404); // 예전 요청 API는 없다
    await page.goto("/login");
    await page.getByRole("link", { name: "아이디·비밀번호 찾기" }).click();
    await expect(page).toHaveURL(/\/account-help$/);
    await expect(page.getByRole("heading", { level: 1, name: "아이디·비밀번호 찾기" })).toBeVisible();
    const guide = page.getByRole("list", { name: "찾는 순서" });
    await expect(guide.getByRole("listitem")).toHaveCount(4);
    await expect(guide).toContainText("관리자 이메일");
    await expect(guide).toContainText("이름·학번·가입한 학교 이메일");
    await expect(guide).toContainText("임시 비밀번호");
    await expect(page.getByRole("textbox")).toHaveCount(0); // 입력 양식 없음
    await expect(page.getByRole("button", { name: /요청 보내기/ })).toHaveCount(0);
    await expect(guide).toContainText("globebrief026@gmail.com"); // 관리자 이메일 (글자로)
    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0); // 메일 쓰기 링크는 만들지 않는다
    // 메일 양식: 제목·본문을 복사 버튼으로 (예시는 따로 보여 주기만)
    const form = page.getByRole("region", { name: "메일 양식" });
    await expect(form).toContainText("[GlobeBrief] 아이디·비밀번호 찾기 요청");
    await expect(form).toContainText("가입한 학교 이메일:");
    await expect(form).toContainText("홍길동"); // 작성 예시
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await form.getByRole("button", { name: "본문 복사" }).click();
    await expect(form.getByRole("status")).toContainText("복사했습니다");
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("이름:");
    expect(copied).toContain("요청 내용: 비밀번호 재설정 / 아이디 찾기");
    expect(copied).not.toContain("홍길동"); // 빈 양식만 복사
    await form.getByRole("button", { name: "제목 복사" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("[GlobeBrief] 아이디·비밀번호 찾기 요청");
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
  /** 지구본 그림 영역을 마우스 왼쪽 버튼으로 누른다 (불러오는 중 자리 표시가 아니라 지구본이 그 자리에 뜬 뒤) */
  /** 지구본이 화면 가운데에 뜰 때까지 (불러오는 중 자리 표시가 아니라) */
  const globeReady = async (page: Page) => {
    const { x, y } = vpCenter(page);
    await expect
      .poll(() => page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest("[data-globe-surface]"), [x, y]), { timeout: 45_000 }) // PC가 바쁘면 지구본 첫 화면이 20초를 넘기기도 한다
      .toBe(true);
  };
  const clickGlobe = async (page: Page) => {
    await globeReady(page);
    const { x, y } = vpCenter(page);
    await page.mouse.click(x, y);
  };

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

  test("explore: '자세히 보기' on the selected country's label opens its card even when the label sits over that country", async ({ page }) => {
    test.slow();
    // 러시아처럼 큰 나라는 말풍선이 그 나라 땅 위에 뜬다 — 말풍선을 누른 것이 지구본의 "같은 나라 다시 누름(선택 해제)"으로 새면 안 된다
    await page.goto("/?country=RU");
    await enter(page).click();
    await page.keyboard.press("Space"); // 회전 멈춤 (말풍선이 움직이지 않게)
    const label = page.locator("button[data-code=RU]");
    await label.waitFor({ state: "visible", timeout: 30_000 });
    await page.waitForTimeout(3000); // 카메라 이동이 끝날 때까지
    // 사람처럼: 말풍선 위에 마우스를 잠시 올려 둔 뒤 누른다 (지구본이 마우스 아래 나라를 기록할 시간)
    const box = (await label.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await page.waitForTimeout(2000);
    await page.mouse.down();
    await page.mouse.up();
    await expect(exit(page)).toHaveCount(0); // 둘러보기를 나와
    await expect(page).toHaveURL(/country=RU/); // 선택은 그대로
    await expect(card(page, "러시아")).toBeVisible(); // 국가 카드가 열린다
  });

  test("auto-rotate: starts on entering; only a left click on the globe stops it; no idle resume; on/off toggle", async ({ page }) => {
    await page.clock.install();
    await page.goto("/?country=");
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "on"); // 메인에서도 돈다 (2026-11-27)
    await enter(page).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "on"); // 들어가자마자 회전
    const { x, y } = vpCenter(page);
    // 지구본이 뜬 것만 확인 (누르면 가운데 나라가 골라져 회전이 멈춘다 — 나라를 고르면 멈춤, 2026-11-27)
    await globeReady(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 400); // 휠 확대·축소로는 멈추지 않음
    await page.mouse.click(x, y, { button: "right" }); // 오른쪽 버튼도 아님
    await page.keyboard.press("ArrowLeft"); // 키보드도 아님
    await page.getByRole("button", { name: "확대" }).click(); // 조작 버튼도 아님
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await clickGlobe(page); // 지구본 왼쪽 클릭 → 멈춤
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await page.clock.fastForward(61_000); // 조작이 없어도 저절로 다시 돌지 않음
    await expect(section).toHaveAttribute("data-auto-rotate", "off");

    // 자동 회전 켜기/끄기는 레이어 패널의 '설정'에 있다 (회전 버튼과 헷갈리지 않게)
    await expect(page.getByRole("button", { name: "자동 회전" })).toHaveCount(0);
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const toggle = page.getByRole("checkbox", { name: /자동 회전/ });
    await toggle.uncheck(); // 끄기 → 멈춘 그대로
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await toggle.check(); // 켜면 바로 회전
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await toggle.uncheck(); // 회전 중에 끄면 바로 멈춤
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await exit(page).click();
    await enter(page).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "off"); // 꺼 두면 들어가도 돌지 않음
    await page.keyboard.press("Escape");
    await expect(page.getByRole("checkbox", { name: /자동 회전/ })).toHaveCount(0); // 대시보드에는 없음
  });

  test("main screen: the globe rotates on arrival; the pause/play button controls it; picking a country stops it", async ({ page }) => {
    await page.goto("/?country=");
    const section = globe(page);
    const spin = page.getByRole("button", { name: "지구본 회전" });
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await expect(spin).toHaveAttribute("aria-pressed", "true"); // ⏸
    await spin.click();
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await spin.evaluate((b) => (b as HTMLElement).blur()); // 버튼에 포커스가 있으면 스페이스바가 버튼을 누르므로
    await page.keyboard.press("Space"); // 메인에서는 스페이스바가 페이지 스크롤 — 회전 단축키 아님
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await spin.click();
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await searchCountry(page, "일본"); // 나라를 고르면 멈춘다 (돌면 고른 나라가 화면 밖으로)
    await expect(card(page, "일본")).toBeVisible({ timeout: 20_000 }); // 선택은 주소(router.replace)가 바뀐 뒤 — PC가 바쁘면 느리다
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await card(page, "일본").getByRole("button", { name: "국가 카드 닫기" }).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "off"); // 저절로 다시 돌지 않음
  });

  test("reduced motion: the main globe starts paused but can still be started", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/?country=");
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await page.getByRole("button", { name: "지구본 회전" }).click();
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
  });

  test("rotate button and Space bar start/stop at once and follow the real state", async ({ page }) => {
    await page.goto("/?country=");
    const section = globe(page);
    await enter(page).click();
    const spin = page.getByRole("button", { name: "지구본 회전" });
    await expect(spin).toHaveAttribute("aria-pressed", "true"); // 들어가자마자 회전 중 → ⏸
    await spin.click(); // 회전 중에 누르면 멈춤 (포커스는 이 버튼에)
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Space"); // 스페이스바: 한 번만 바뀐다 (포커스된 버튼이 또 눌리지 않음)
    await expect(spin).toHaveAttribute("aria-pressed", "true");
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.keyboard.press("Space");
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
    await page.keyboard.press("Space");
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await clickGlobe(page); // 지구본을 눌러 멈추면 버튼도 ▶로
    await expect(spin).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    await page.getByRole("checkbox", { name: /자동 회전/ }).uncheck(); // 자동 회전을 꺼도
    await page.keyboard.press("Escape"); // 나갔다가 다시 들어오면 (자동 회전 꺼짐) 멈춘 채로 시작
    await enter(page).click();
    await page.keyboard.press("Space"); // 스페이스바·버튼으로는 바로 회전
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
  });

  test("touch: one-finger drag on the globe stops the rotation, a two-finger pinch does not", async ({ page }) => {
    await page.goto("/?country=");
    await enter(page).click();
    const section = globe(page);
    const { x, y } = vpCenter(page);
    await expect
      .poll(() => page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest("[data-globe-surface]"), [x, y]), { timeout: 45_000 }) // PC가 바쁘면 지구본 첫 화면이 20초를 넘기기도 한다
      .toBe(true);
    /** 지구본 위에서 손가락 포인터 이벤트를 보낸다 (헤드리스 Chrome에는 실제 터치 화면이 없음) */
    const touch = (type: string, id: number, dx: number, dy = 0) =>
      page.evaluate(
        ([type, id, px, py]) => {
          const el = document.elementFromPoint(px as number, py as number)!;
          el.dispatchEvent(new PointerEvent(type as string, { pointerType: "touch", pointerId: id as number, clientX: px as number, clientY: py as number, bubbles: true }));
        },
        [type, id, x + dx, y + dy],
      );
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    // 두 손가락 확대·축소: 계속 회전
    await touch("pointerdown", 11, 0);
    await touch("pointerdown", 12, 40);
    await touch("pointermove", 11, -30);
    await touch("pointermove", 12, 80);
    await touch("pointerup", 11, -30);
    await touch("pointerup", 12, 80);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    // 살짝 닿기만 하면 아님
    await touch("pointerdown", 13, 0);
    await touch("pointermove", 13, 3);
    await touch("pointerup", 13, 3);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    // 한 손가락으로 끌기: 멈춤
    await touch("pointerdown", 14, 0);
    await touch("pointermove", 14, 30, 10);
    await touch("pointerup", 14, 30, 10);
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
  });

  test("shortcut help (/ or ?) lists the keys; Esc closes only the help; +/- zoom keys keep rotating", async ({ page }) => {
    await page.goto("/?country=");
    await enter(page).click();
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.keyboard.press("Slash"); // Shift 없이 /
    const help = page.getByRole("dialog", { name: "단축키" });
    await expect(help).toBeVisible();
    for (const k of ["스페이스바", "S", "E", "+", "/", "Esc"]) await expect(help.getByText(k, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+Slash"); // ? 로도 열린다
    await expect(help).toBeVisible();
    await page.keyboard.press("Escape"); // 안내만 닫힘
    await expect(help).toHaveCount(0);
    await expect(exit(page)).toBeVisible(); // 둘러보기는 그대로
    await page.keyboard.press("Equal");
    await page.keyboard.press("Minus");
    await expect(section).toHaveAttribute("data-auto-rotate", "on"); // 확대·축소 단축키로는 멈추지 않음
    const vp = page.viewportSize()!;
    if (vp.width >= 768) {
      await page.getByRole("button", { name: "단축키 보기" }).click(); // 넓은 화면: ⌨ 버튼으로도 연다
      await expect(help).toBeVisible();
      await help.getByRole("button", { name: "단축키 안내 닫기" }).click();
      await expect(help).toHaveCount(0);
    } else {
      await expect(page.getByRole("button", { name: "단축키 보기" })).toBeHidden(); // 휴대폰: 키보드가 없으니 버튼 없음
    }
  });

  test("layer shortcuts S/E/F toggle satellites, earthquakes, flights without stopping the rotation", async ({ page }) => {
    await page.goto("/?country=");
    await enter(page).click();
    const section = globe(page);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    const sat = panel.getByRole("checkbox", { name: /위성/ });
    const quake = panel.getByRole("checkbox", { name: /지진/ });
    const flight = panel.getByRole("checkbox", { name: /비행기/ });
    await expect(sat).toHaveAttribute("aria-keyshortcuts", "S");
    await page.keyboard.press("s");
    await expect(sat).toBeChecked();
    await page.keyboard.press("e");
    await expect(quake).toBeChecked();
    if (!FLIGHTS_SUBSCRIBERS_ONLY) {
      await page.keyboard.press("f");
      await expect(flight).toBeChecked();
      await page.keyboard.press("f");
      await expect(flight).not.toBeChecked();
    }
    await page.keyboard.press("s");
    await expect(sat).not.toBeChecked();
    await quake.uncheck(); // 패널에서 직접 고르는 것도 회전을 멈추지 않음
    await page.keyboard.press("e"); // 체크박스에 포커스가 있어도 글자 단축키는 동작
    await expect(quake).toBeChecked();
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    // 좁은 화면: 패널은 화면 아래 시트라 지구본 가운데를 가리지 않는다
    const box = (await panel.boundingBox())!;
    const vp = page.viewportSize()!;
    if (vp.width < 640) expect(box.y).toBeGreaterThan(vp.height / 2);
    else expect(box.x).toBeLessThan(vp.width / 2);
    await clickGlobe(page); // 지구본을 직접 누르면 멈춤
    await expect(section).toHaveAttribute("data-auto-rotate", "off");
  });

  test("conflict zones (UCDP): offline failure is shown, not faked; C shortcut toggles it; rotation keeps going", async ({ page, request }) => {
    const api = await request.get("/api/layers/conflicts");
    expect(api.status()).toBe(503); // E2E는 외부 호출 없음 (LAYERS_OFFLINE=1) — 가짜 분쟁 자료로 채우지 않는다
    expect((await api.json()).error.code).toBe("LAYERS_OFFLINE");

    await page.goto("/?country=");
    await enter(page).click();
    const section = globe(page);
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    const box = panel.getByRole("checkbox", { name: /분쟁·폭력/ });
    await expect(box).toHaveAttribute("aria-keyshortcuts", "C");
    await expect(panel.getByText(/나라 색 = 한 해 사망자 규모/)).toBeVisible(); // 기준을 화면에 적는다
    await page.keyboard.press("c");
    await expect(box).toBeChecked();
    const status = layerStatus(page);
    await expectStatusLine(page, /분쟁 자료를 불러오지 못함/);
    await expect(section).toHaveAttribute("data-auto-rotate", "on");
    await page.keyboard.press("Shift+Slash");
    await expect(page.getByRole("dialog", { name: "단축키" }).getByText("C", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("c");
    await expect(box).not.toBeChecked();
    await expect(status).toHaveCount(0);
  });

  test("layer status sits bottom-right clear of the left controls; folded by default with errors still shown; 'more' is remembered", async ({ page }) => {
    test.slow(); // 지구본을 두 번(새로고침 전후) 그린다
    await page.goto("/?country=");
    await enter(page).click();
    await page.getByRole("button", { name: "지구본 레이어" }).click();
    const panel = page.getByRole("group", { name: "지구본 레이어" });
    for (const name of [/위성/, /지진/, /분쟁·폭력/]) await panel.getByRole("checkbox", { name }).check();
    // 레이어 버튼에 켜진 수 (배지 + 이름)
    await expect(page.getByRole("button", { name: "지구본 레이어 (3개 켜짐)" })).toBeVisible();
    const status = page.getByRole("status", { name: "레이어 상태" });
    const vp = page.viewportSize()!;
    // 좁은 화면: 레이어 패널(아래쪽 시트)이 열려 있는 동안 정보 칸은 숨긴다 (겹침)
    if (vp.width < 640) await expect(status).toBeHidden();
    await panel.getByRole("button", { name: "레이어 닫기" }).click();
    // 접혀 있어도 실패는 감추지 않는다
    await expect(status.getByText(/지진 자료를 불러오지 못함/)).toBeVisible({ timeout: 15_000 });
    await expect(status.getByText(/분쟁 자료를 불러오지 못함/)).toBeVisible({ timeout: 15_000 });
    // 휴대폰: 기본은 요약 막대 (2026-12-02 — 펼친 칸이 지구본 아래쪽 절반을 가렸음). 펼치기를 눌러야 '레이어 정보'·자세히가 보인다
    const expand = status.getByRole("button", { name: /펼치기/ });
    if (vp.width < 640) {
      await expect(status.getByText("레이어 정보")).toBeHidden();
      const folded = (await status.boundingBox())!;
      expect(folded.height).toBeLessThan(vp.height * 0.3);
      await expand.click();
      await expect(status.getByText("레이어 정보")).toBeVisible();
    } else await expect(expand).toBeHidden();
    const more = status.getByRole("button", { name: /자세히/ });
    await expect(more).toHaveAttribute("aria-expanded", "false");

    // 왼쪽 조작 버튼 열과 겹치지 않는다 (2026-11-27: 레이어를 다 켜면 상태 칸이 버튼을 덮었음)
    const bar = (await page.getByRole("toolbar", { name: "지구본 조작" }).boundingBox())!;
    const box = (await status.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(bar.x + bar.width);
    expect(box.x + box.width).toBeGreaterThan(vp.width - 40); // 오른쪽에 붙는다
    expect(box.y).toBeGreaterThan(64); // 위쪽 나가기 버튼·안내를 덮지 않는다

    await more.click();
    await expect(status.getByRole("button", { name: /간단히/ })).toHaveAttribute("aria-expanded", "true");
    await page.reload();
    await enter(page).click();
    if (vp.width < 640) await expand.click({ timeout: 15_000 }); // 휴대폰 요약 막대는 들어갈 때마다 접힌 채로 (지구본을 먼저 보게)
    await expect(status.getByRole("button", { name: /간단히/ })).toHaveAttribute("aria-expanded", "true", { timeout: 15_000 }); // 펼침 기억
  });

  test("explore hint fades after a few seconds and comes back when the mouse goes to the top", async ({ page }) => {
    await page.goto("/?country=");
    await enter(page).click();
    const hint = page.getByText(/드래그로 둘러보고/);
    await expect(hint).toHaveCSS("opacity", "1");
    // 실제 시간으로 기다린다 (가짜 시계는 지구본 화면을 함께 돌려 흔들렸다). PC가 바쁘면 타이머·화면 갱신이 늦어 넉넉히
    await expect(hint).toHaveCSS("opacity", "0", { timeout: 20_000 }); // 5초 뒤 + 흐려지는 0.5초
    const vp = page.viewportSize()!;
    await page.mouse.move(vp.width / 2, vp.height / 2);
    await page.mouse.move(vp.width / 2, 40, { steps: 4 });
    await expect(hint).toHaveCSS("opacity", "1", { timeout: 15_000 }); // PC가 바쁘면 마우스 이동 처리·전환이 늦다
  });

  test("fun layers (satellites, earthquakes) exist only in explore; offline failures are shown, not faked; choice is remembered", async ({ page, request }) => {
    test.slow(); // 지구본을 두 번(새로고침 전후) 그린다 — CPU로 그리는 헤드리스에서는 동시 실행 시 1분 가까이 걸린다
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
    const status = layerStatus(page);
    // 처음 부르는 API는 다른 테스트와 동시에 돌 때 몇 초 걸릴 수 있다
    await expectStatusLine(page, /지진 자료를 불러오지 못함/);
    await expectStatusLine(page, /LAYERS_OFFLINE/);
    await sat.check();
    await expectStatusLine(page, /위성 자료를 불러오지 못함/);

    await exit(page).click();
    await expect(status).toHaveCount(0); // 둘러보기 밖에서는 레이어 표시 없음
    await page.reload();
    await enter(page).click();
    await expect(status.getByText(/지진 자료를 불러오지 못함/)).toBeVisible({ timeout: 15_000 }); // 켠 상태 기억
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
    const status = layerStatus(page);
    await expectStatusLine(page, /비행기 자료를 불러오지 못함/);
    await expectStatusLine(page, /LAYERS_OFFLINE/);
    await flights.uncheck();
    await expect(status).toHaveCount(0);
  });
});

/**
 * 레이어 상태 칸의 한 줄 확인. 좁은 화면은 레이어 패널(아래쪽 시트)이 열려 있는 동안 정보 칸을 숨기므로(겹침)
 * 그때는 칸 안에 있는지만 본다 — 패널을 닫으면 보이는 것은 위치 테스트에서 확인
 */
async function expectStatusLine(page: Page, text: RegExp, timeout = 15_000) {
  const line = layerStatus(page).getByText(text).first();
  if (page.viewportSize()!.width < 640) await expect(line).toBeAttached({ timeout });
  else await expect(line).toBeVisible({ timeout });
}
/** 레이어 상태 칸 (숨겨져 있어도 찾는다 — 끄면 칸 자체가 없어지는지 볼 때) */
const layerStatus = (page: Page) => page.getByRole("status", { name: "레이어 상태", includeHidden: true });

function vpCenter(page: Page) {
  const vp = page.viewportSize()!;
  return { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2) };
}

test.describe("display language (2026-11-19)", () => {
  /** 화면 글자에서 한국어를 찾는다. 언어 이름(한국어)과 한국어 원문을 일부러 보여 주는 곳([lang=ko])은 뺀다 */
  const koreanLeft = (page: Page) =>
    page.evaluate(() => {
      const out: string[] = [];
      const walk = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const el = n.parentElement!;
        if (!/[가-힣]/.test(n.textContent ?? "") || el.closest('[lang="ko"], option') || !el.checkVisibility()) continue;
        out.push(n.textContent!.trim());
      }
      return out.filter((s) => s !== "한국어");
    });

  test("top-bar switch turns screens English, is remembered, and Settings switches back", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/settings");
    await page.getByRole("button", { name: "표시 언어 변경" }).click();
    await page.getByRole("menuitemradio", { name: "English" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My info & settings" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("navigation", { name: "Main menu" })).not.toContainText(/[가-힣]/);

    for (const path of ["/", "/?country=JP", "/?country=KR&tab=market", "/settings", "/news", "/market", "/feed", "/notifications", "/interests", "/briefing", "/login", "/signup", "/account-help", "/credits"]) {
      await page.goto(path);
      await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await koreanLeft(page), path).toEqual([]);
    }

    await page.goto("/settings");
    await page.getByLabel(/Display language/).selectOption("ko");
    await expect(page.getByRole("heading", { level: 1, name: "내 정보·설정" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  });

  test("legal documents stay Korean and say so in English mode", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/privacy");
    await page.getByRole("button", { name: "표시 언어 변경" }).click();
    await page.getByRole("menuitemradio", { name: "English" }).click();
    await expect(page.getByText("This document is available in Korean only.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "개인정보 처리방침" })).toBeVisible();
  });
});

test.describe("header (2026-11-19)", () => {
  test("terms · privacy · credits links sit at the very bottom of the screen even on a short page", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/notifications"); // 시연 모드: 내용이 짧은 화면
    const links = page.getByRole("navigation", { name: "약관·정책" }).last();
    await expect(links.getByRole("link", { name: "개인정보 처리방침" })).toBeVisible();
    const { short, footerBottom, vh } = await page.evaluate(() => ({
      short: document.documentElement.scrollHeight <= window.innerHeight,
      footerBottom: document.querySelector("body > footer")!.getBoundingClientRect().bottom,
      vh: window.innerHeight,
    }));
    if (short) expect(Math.abs(footerBottom - vh)).toBeLessThanOrEqual(1); // 화면 중간에 뜨지 않고 바닥에 붙는다
  });

  test("bell goes straight to the notifications page (mark all read lives there)", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/news");
    const bell = page.getByRole("link", { name: /^알림/ });
    await expect(page.getByRole("menu", { name: "알림" })).toHaveCount(0); // 메뉴 없이 바로 이동
    await bell.click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(bell).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("button", { name: "모두 읽음" })).toBeVisible();
  });

  test("demo mode has no login: the header shows no login / sign-up buttons; the forms say they are previews", async ({ page }) => {
    await withoutGlobe(page);
    await page.goto("/news");
    const header = page.getByRole("banner");
    await expect(header.getByRole("link", { name: "로그인" })).toHaveCount(0);
    await expect(header.getByRole("link", { name: "회원가입" })).toHaveCount(0);
    await expect(header.getByRole("button", { name: "시연 데이터 안내" })).toBeVisible();
    await page.goto("/signup");
    await expect(page.getByRole("note")).toContainText("양식 미리보기");
  });
});
