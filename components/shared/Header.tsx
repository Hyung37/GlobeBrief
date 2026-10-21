"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useApp } from "../providers/AppProvider";
import { GlobalSearch } from "./GlobalSearch";

const NAV = [
  { href: "/", label: "세계 탐색" },
  { href: "/feed", label: "관심 피드" },
  { href: "/notifications", label: "알림" },
];

function Logo() {
  // Unique per instance: the desktop and mobile headers both render a logo, and a gradient
  // defined inside the hidden (display:none) copy cannot be referenced by the visible one.
  const gid = useId();
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 text-xl font-extrabold tracking-tight text-ink group-data-[overlay]:text-white">
      <svg aria-hidden viewBox="0 0 32 32" className="h-8 w-8">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3b8cff" />
            <stop offset="1" stopColor="#0b4fc7" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="15" fill={`url(#${gid})`} />
        <path d="M7 11c3 1 4 3 7 3s2 4 5 4 3 3 1 6M18 5c-1 3 1 4 3 5s4 1 5 4" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      GlobeBrief
    </Link>
  );
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function DemoPill() {
  const { mode } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  if (mode !== "demo") return null;
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="예시 데이터"
        className="whitespace-nowrap rounded-xl bg-accent-soft px-2.5 py-1.5 text-xs font-bold text-demo sm:px-3.5 sm:py-2 sm:text-sm group-data-[overlay]:bg-sky-400/20 group-data-[overlay]:text-sky-100 group-data-[overlay]:ring-1 group-data-[overlay]:ring-sky-300/30"
      >
        <span className="sm:hidden">예시</span>
        <span className="hidden sm:inline">예시 데이터</span>
      </button>
      {open && (
        <div role="dialog" aria-label="예시 데이터 안내" className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-white p-4 text-sm shadow-[var(--shadow-card)]">
          <p className="font-bold">시연용 예시 데이터입니다</p>
          <p className="mt-1 text-ink-2">모든 기사·관계·가격은 가상이며 실제 사건이 아닙니다. 관심 목록과 알림은 이 브라우저에만 저장됩니다.</p>
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { mode, signedIn } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const item = "block rounded-lg px-3 py-2 text-sm hover:bg-soft";
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="내 메뉴" className="grid h-9 w-9 place-items-center rounded-full bg-[#dfe5ee] text-white group-data-[overlay]:bg-white/20">
        <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
          <circle cx="12" cy="9" r="4" />
          <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6z" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-line bg-white p-1.5 shadow-[var(--shadow-card)]" onClick={() => setOpen(false)}>
          <p className="px-3 py-2 text-xs text-muted">{mode === "demo" ? "예시 프로필 · 이 브라우저에만 저장" : signedIn ? "로그인됨" : "로그인하지 않음"}</p>
          <Link role="menuitem" href="/interests" className={item}>관심 관리</Link>
          <Link role="menuitem" href="/settings" className={item}>설정</Link>
          {mode === "live" &&
            (signedIn ? (
              <button
                role="menuitem"
                className={`${item} w-full text-left`}
                onClick={async () => {
                  await getSupabaseBrowserClient().auth.signOut();
                  window.location.assign(new URL("/", window.location.origin));
                }}
              >
                로그아웃
              </button>
            ) : (
              <Link role="menuitem" href="/login" className={item}>로그인</Link>
            ))}
        </div>
      )}
    </div>
  );
}

function Bell() {
  const { unread } = useApp();
  return (
    <Link href="/notifications" aria-label={unread ? `알림, 읽지 않음 ${unread}개` : "알림"} className="relative grid h-9 w-9 place-items-center rounded-full text-ink-2 hover:bg-soft group-data-[overlay]:text-white group-data-[overlay]:hover:bg-white/10">
      <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" />
        <path d="M10 20.5a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

function LangSelect() {
  const { lang, setPrefs } = useApp();
  return (
    <label className="relative flex items-center">
      <span className="sr-only">기사 표시 언어</span>
      <select
        value={lang}
        onChange={(e) => setPrefs({ display_language: e.target.value as "ko" | "en" })}
        className="appearance-none bg-transparent py-1 pl-1 pr-6 text-sm font-medium text-ink group-data-[overlay]:text-white [&>option]:text-ink"
      >
        <option value="ko">한국어</option>
        <option value="en">English</option>
      </select>
      <svg aria-hidden viewBox="0 0 24 24" className="pointer-events-none absolute right-0 h-4 w-4 text-ink-2 group-data-[overlay]:text-white/80" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </label>
  );
}

export function Header() {
  const path = usePathname();
  // On the globe page the header floats over space as dark glass; elsewhere it is the light bar.
  const overlay = path === "/";
  const [searchOpen, setSearchOpen] = useState(false);

  const nav = (
    <nav aria-label="주요 메뉴" className="flex h-full items-stretch gap-1">
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex items-center whitespace-nowrap px-2 text-sm font-semibold sm:px-3 sm:text-[15px] ${active ? "text-accent group-data-[overlay]:text-sky-300" : "text-ink-2 hover:text-ink group-data-[overlay]:text-white/80 group-data-[overlay]:hover:text-white"}`}
          >
            {n.label}
            {active && <span aria-hidden className="absolute inset-x-2 bottom-0 h-[3px] rounded-full bg-accent group-data-[overlay]:bg-sky-300" />}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <header
      data-overlay={overlay || undefined}
      className={`group z-40 h-[var(--header-h)] backdrop-blur ${overlay ? "fixed inset-x-0 top-0 border-b border-white/10 bg-slate-950/40" : "sticky top-0 border-b border-line bg-white/95"}`}
    >
      {/* Desktop */}
      <div className="mx-auto hidden h-full max-w-[1600px] items-stretch gap-6 px-6 md:flex">
        <div className="flex items-center">
          <Logo />
        </div>
        {nav}
        <div className="ml-auto flex items-center gap-4">
          <div className="w-[min(320px,28vw)]">
            <GlobalSearch />
          </div>
          <LangSelect />
          <Bell />
          <ProfileMenu />
          <DemoPill />
        </div>
      </div>

      {/* Mobile: two rows */}
      <div className="flex h-full flex-col md:hidden">
        <div className="flex h-14 items-center gap-2 px-4">
          <Logo />
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => setSearchOpen((v) => !v)} aria-label="검색" aria-expanded={searchOpen} className="grid h-9 w-9 place-items-center rounded-full text-ink-2 hover:bg-soft group-data-[overlay]:text-white group-data-[overlay]:hover:bg-white/10">
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </button>
            <Bell />
            <ProfileMenu />
          </div>
        </div>
        <div className="flex h-12 items-stretch justify-between gap-1 px-2">
          {nav}
          <div className="flex items-center gap-2 pr-2">
            <LangSelect />
            <DemoPill />
          </div>
        </div>
        {searchOpen && (
          <div className="absolute inset-x-0 top-full border-b border-line bg-white p-3 shadow-[var(--shadow-card)]">
            <GlobalSearch autoFocus onDone={() => setSearchOpen(false)} />
          </div>
        )}
      </div>
    </header>
  );
}
