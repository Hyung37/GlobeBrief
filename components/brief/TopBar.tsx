"use client";
// 시안 헤더: 로고·소개 · 메뉴(탐색·뉴스·시장·AI 브리핑·관심) · 통합 검색 · 알림 · 언어 · 로그인/내 계정
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout, toast, useAccount, useToast } from "@/lib/client/account";
import { genderLabel } from "@/lib/auth/rules";
import type { Lang } from "@/lib/contracts/ai";
import { useApp } from "../providers/AppProvider";
import { Meta } from "../shared/ui";
import { Flag } from "../shared/Flag";
import { stockHref } from "./market";
import { SearchBox } from "./Search";

const NAV = [
  { href: "/", ko: "탐색", en: "Explore", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" },
  { href: "/news", ko: "뉴스", en: "News", icon: "M5 5h14v14H5zM8 9h8M8 12h8M8 15h5" },
  { href: "/market", ko: "시장", en: "Markets", icon: "M4 19V5M4 19h16M8 15l3-4 3 2 5-6" },
  { href: "/briefing", ko: "AI 브리핑", en: "AI briefing", icon: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z" },
  { href: "/interests", ko: "관심", en: "Watchlist", icon: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" },
];

function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5">
      <svg aria-hidden viewBox="0 0 32 32" className="h-9 w-9 text-accent">
        <circle cx="16" cy="16" r="13.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
        <ellipse cx="16" cy="16" rx="6" ry="13.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M3 16h26M5 9.5h22M5 22.5h22" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
      <span className="text-2xl font-extrabold tracking-tight text-brand">GlobeBrief</span>
    </Link>
  );
}

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** 시연 모드: 로그인 대신 "시연 데이터" 표시 (모든 화면 헤더에 유지 — AGENTS.md 원칙 1) */
function DemoBadge() {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={box} className="relative ml-1">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t("시연 데이터 안내", "About demo data")}
        className="whitespace-nowrap rounded-full bg-accent-soft px-3 py-2 text-xs font-bold text-demo sm:text-sm"
      >
        {t("시연 데이터", "Demo data")}
      </button>
      {open && (
        <div role="dialog" aria-label={t("시연 데이터 안내", "About demo data")} className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-line bg-white p-4 text-sm shadow-panel">
          <p className="font-bold">{t("시연 모드입니다", "You're in demo mode")}</p>
          <p className="mt-1 text-ink-2">
            {t(
              "실제 뉴스 수집이 연결되기 전이라 뉴스·피드·알림·AI 브리핑은 준비 중입니다. 가상 기사는 보여주지 않습니다. 시장 시세는 KRX·Alpha Vantage의 실제 일별 종가입니다. 로그인·관심 설정은 실제 계정 저장소(Supabase)가 연결된 뒤 사용할 수 있습니다.",
              "Live news collection isn't connected yet, so news, feed, notifications and AI briefings are coming soon. No made-up articles are shown. Market prices are real daily closes from KRX and Alpha Vantage. Log in and watchlist settings will work once the account store (Supabase) is connected.",
            )}
          </p>
          <div className="mt-3 flex gap-3 text-xs font-semibold">
            <Link href="/feed" onClick={() => setOpen(false)} className="text-accent">{t("관심 피드", "My feed")}</Link>
            <Link href="/settings" onClick={() => setOpen(false)} className="text-accent">{t("설정", "Settings")}</Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** 알림 종: 누르면 '알림 보기'와 '모두 읽음' (알림 화면에 가지 않고도 읽음 처리) */
function BellMenu() {
  const { unread, personal, refreshUnread, t, errorText } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const readAll = async () => {
    setBusy(true);
    try {
      await personal.markAllRead();
      refreshUnread();
      toast(t("알림을 모두 읽음으로 표시했습니다", "Marked all notifications as read"));
      setOpen(false);
      button.current?.focus();
    } catch (err) {
      toast(errorText(err, "읽음 처리하지 못했습니다", "Couldn't mark notifications as read."));
    }
    setBusy(false);
  };

  const item = "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-ink-2 hover:bg-soft focus:bg-soft focus:outline-none disabled:opacity-40";
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={unread ? t(`알림 (안 읽음 ${unread}개)`, `Notifications (${unread} unread)`) : t("알림", "Notifications")}
        className="relative grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-soft"
      >
        <Icon d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20a2 2 0 0 0 4 0" />
        {unread > 0 && (
          <span aria-hidden className="absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[10px] font-bold leading-[18px] text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="menu" aria-label={t("알림", "Notifications")} className="absolute right-0 top-12 z-50 w-56 rounded-2xl border border-line bg-white p-1.5 shadow-panel">
          <p className="px-3 py-1.5 text-xs text-muted">{unread ? t(`읽지 않은 알림 ${unread}개`, `${unread} unread`) : t("새 알림이 없습니다", "No new notifications")}</p>
          <Link ref={first} role="menuitem" href="/notifications" onClick={() => setOpen(false)} className={item}>
            {t("알림 보기", "View notifications")}
          </Link>
          <button type="button" role="menuitem" disabled={busy || unread === 0} onClick={readAll} className={item}>
            {busy ? t("처리 중…", "Working…") : t("모두 읽음", "Mark all read")}
          </button>
        </div>
      )}
    </div>
  );
}

const LANGS: { code: Lang; flag: string; label: string }[] = [
  { code: "ko", flag: "KR", label: "한국어" },
  { code: "en", flag: "US", label: "English" },
];

/** 표시 언어 바꾸기 (설정 화면의 '표시 언어'와 같음: 로그인했으면 계정에, 아니면 이 브라우저에 저장) */
function LangMenu() {
  const { lang, setPrefs, t, errorText } = useApp();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  useEffect(() => {
    if (!open) return;
    // 열리면 지금 언어 항목에 초점
    items.current[LANGS.findIndex((l) => l.code === lang)]?.focus();
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, lang]);

  const choose = async (code: Lang) => {
    setOpen(false);
    button.current?.focus();
    if (code === lang) return;
    try {
      await setPrefs({ display_language: code });
    } catch (err) {
      toast(errorText(err, "표시 언어를 저장하지 못했습니다", "Couldn't save the display language."));
    }
  };

  const onMenuKey = (e: React.KeyboardEvent, i: number) => {
    const n = LANGS.length;
    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (move) {
      e.preventDefault();
      items.current[(i + move + n) % n]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      items.current[e.key === "Home" ? 0 : n - 1]?.focus();
    } else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("표시 언어 변경", "Change display language")}
        title={t("표시 언어 변경", "Change display language")}
        className="flex items-center gap-1.5 rounded-full px-2 py-2 text-sm font-semibold text-ink-2 hover:bg-soft"
      >
        <Flag code={current.flag} className="h-4 w-6" />
        <span className="hidden lg:inline">{current.label}</span>
      </button>
      {open && (
        <div role="menu" aria-label={t("표시 언어", "Display language")} className="absolute right-0 top-12 z-50 w-40 rounded-2xl border border-line bg-white p-1.5 shadow-panel">
          {LANGS.map((l, i) => (
            <button
              key={l.code}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={l.code === lang}
              lang={l.code}
              tabIndex={-1}
              onClick={() => choose(l.code)}
              onKeyDown={(e) => onMenuKey(e, i)}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-soft focus:bg-soft focus:outline-none ${
                l.code === lang ? "text-accent" : "text-ink-2"
              }`}
            >
              <Flag code={l.flag} className="h-4 w-6" />
              <span className="flex-1">{l.label}</span>
              {l.code === lang && <span aria-hidden>✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 로그인 전: 로그인·회원가입 버튼 / 로그인 후: 아이디 첫 글자 + 메뉴 */
function AccountMenu() {
  const { t, lang, mode } = useApp();
  const acc = useAccount();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // 시연 모드에는 로그인이 없다 — 누를 수 없는 로그인·회원가입 버튼을 보이지 않는다 (안내는 '시연 데이터' 배지)
  if (mode === "demo") return null;
  if (acc.status === "loading") return <div className="skeleton ml-1 h-10 w-10 rounded-full" />;
  if (!acc.user) {
    const next = pathname === "/login" || pathname === "/signup" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return (
      <div className="ml-1 flex items-center gap-1.5">
        <Link href={`/login${next}`} className="rounded-full px-3 py-2 text-sm font-bold text-ink-2 hover:bg-soft">
          {t("로그인", "Log in")}
        </Link>
        <Link href="/signup" className="hidden rounded-full bg-accent px-3.5 py-2 text-sm font-bold text-white hover:bg-accent/90 sm:block">
          {t("회원가입", "Sign up")}
        </Link>
      </div>
    );
  }
  const u = acc.user;
  return (
    <div ref={box} className="relative ml-1">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t(`내 계정 (${u.username})`, `My account (${u.username})`)}
        className="grid h-10 w-10 place-items-center rounded-full bg-accent text-sm font-extrabold text-white ring-2 ring-white hover:bg-accent/90"
      >
        {u.username[0].toUpperCase()}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-60 rounded-2xl border border-line bg-white p-2 shadow-panel">
          <div className="px-3 py-2">
            <p className="truncate font-extrabold">
              {u.username}
              {u.fullName && <span className="ml-1.5 text-xs font-semibold text-muted">{u.fullName}</span>}
            </p>
            <Meta className="text-xs text-muted" items={[u.birthDate, u.age != null && t(`만 ${u.age}세`, `Age ${u.age}`), u.gender && genderLabel(u.gender, lang)]} />
          </div>
          <Link href="/interests" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            {t("내 관심", "My watchlist")} ({acc.countries.length + acc.stocks.length})
          </Link>
          <Link href="/feed" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            {t("관심 피드", "My feed")}
          </Link>
          <Link href="/settings" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            {t("설정", "Settings")}
          </Link>
          {u.role === "admin" && (
            <Link href="/admin" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold text-accent-2 hover:bg-soft">
              {t("관리자 · 가입 승인", "Admin · Sign-up approvals")}
            </Link>
          )}
          <button
            onClick={async () => {
              setOpen(false);
              await logout();
              toast(t("로그아웃했습니다", "Logged out"));
              router.refresh();
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-bad hover:bg-bad-soft"
          >
            {t("로그아웃", "Log out")}
          </button>
        </div>
      )}
    </div>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const notice = useToast();
  const { lang, mode, t } = useApp();
  const acc = useAccount();
  // live 비회원(로그인 전·승인 대기): 메뉴·검색·알림을 숨기고 언어 바꾸기·로그인·회원가입만 (회원 전용 화면으로 가는 길을 열지 않는다)
  const guest = mode === "live" && acc.status !== "user";
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // 검색은 이동만 한다 — 관심 등록은 검색 결과·상세 화면의 ☆로
  const search = (
    <SearchBox
      stocks="all"
      countries
      label={t("국가 · 종목 검색", "Search countries and stocks")}
      placeholder={t("국가, 종목을 검색하세요… (예: 미국, 삼성전자, 애플)", "Search countries or stocks… (e.g. Japan, Samsung, AAPL)")}
      onPickCountry={(code) => router.push(`/?country=${code}`)}
      onPickStock={(s) => router.push(stockHref(s.id))}
    />
  );

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1680px] items-center gap-6 px-4">
          <Logo />
          <p className="hidden shrink-0 text-xs leading-tight text-ink-2 2xl:block">
            {t("세상을 한눈에, 더 가까이", "Explore the world. Understand the news.")}
          </p>
          {!guest && (
          <nav aria-label={t("주요 메뉴", "Main menu")} className="hidden h-full items-stretch gap-1 md:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`flex items-center border-b-2 px-3 text-[15px] font-bold transition ${
                  active(n.href) ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"
                }`}
              >
                {n[lang]}
              </Link>
            ))}
          </nav>
          )}
          {!guest && <div className="hidden min-w-0 flex-1 md:block lg:max-w-xl">{search}</div>}
          <div className="ml-auto flex items-center gap-1">
            {!guest && (
            <>
            <BellMenu />
            </>
            )}
            {/* 언어 바꾸기는 비회원(둘러보기)에게도 보인다 — 화면 문장만 바꾸고 회원 자료는 열지 않음 */}
            <LangMenu />
            {mode === "demo" && <DemoBadge />}
            <AccountMenu />
          </div>
        </div>
        {!guest && <div className="px-4 pb-3 md:hidden">{search}</div>}
      </header>

      {/* 모바일 아래 탭 (시안) — 비회원에게는 없음 */}
      {!guest && (
      <nav aria-label={t("주요 메뉴", "Main menu")} className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active(n.href) ? "text-accent" : "text-muted"}`}>
            <Icon d={n.icon} />
            {n[lang]}
          </Link>
        ))}
      </nav>
      )}

      {notice && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-center text-sm font-semibold text-white shadow-panel md:bottom-8">
          {notice}
        </div>
      )}
    </>
  );
}
