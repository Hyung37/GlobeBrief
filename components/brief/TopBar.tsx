"use client";
// 시안 헤더: 로고·소개 · 메뉴(탐색·뉴스·시장·AI 브리핑·관심) · 통합 검색 · 알림 · 언어 · 로그인/내 계정
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout, toast, useAccount, useToast } from "@/lib/client/account";
import { GENDERS } from "@/lib/auth/rules";
import { useApp } from "../providers/AppProvider";
import { Meta } from "../shared/ui";
import { Flag } from "../shared/Flag";
import { stockHref } from "./market";
import { SearchBox } from "./Search";

const NAV = [
  { href: "/", label: "탐색", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" },
  { href: "/news", label: "뉴스", icon: "M5 5h14v14H5zM8 9h8M8 12h8M8 15h5" },
  { href: "/market", label: "시장", icon: "M4 19V5M4 19h16M8 15l3-4 3 2 5-6" },
  { href: "/briefing", label: "AI 브리핑", icon: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z" },
  { href: "/interests", label: "관심", icon: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" },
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
        aria-label="시연 데이터 안내"
        className="whitespace-nowrap rounded-full bg-accent-soft px-3 py-2 text-xs font-bold text-demo sm:text-sm"
      >
        시연 데이터
      </button>
      {open && (
        <div role="dialog" aria-label="시연 데이터 안내" className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-line bg-white p-4 text-sm shadow-panel">
          <p className="font-bold">시연 모드입니다</p>
          <p className="mt-1 text-ink-2">
            실제 뉴스 수집이 연결되기 전이라 뉴스·피드·알림·AI 브리핑은 준비 중입니다. 가상 기사는 보여주지 않습니다. 시장 시세는 KRX·Alpha Vantage의 실제 일별 종가입니다. 로그인·관심 설정은 실제 계정 저장소(Supabase)가 연결된 뒤 사용할 수 있습니다.
          </p>
          <div className="mt-3 flex gap-3 text-xs font-semibold">
            <Link href="/feed" onClick={() => setOpen(false)} className="text-accent">관심 피드</Link>
            <Link href="/settings" onClick={() => setOpen(false)} className="text-accent">설정</Link>
          </div>
        </div>
      )}
    </div>
  );
}

/** 로그인 전: 로그인·회원가입 버튼 / 로그인 후: 아이디 첫 글자 + 메뉴 */
function AccountMenu() {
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

  if (acc.status === "loading") return <div className="skeleton ml-1 h-10 w-10 rounded-full" />;
  if (!acc.user) {
    const next = pathname === "/login" || pathname === "/signup" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return (
      <div className="ml-1 flex items-center gap-1.5">
        <Link href={`/login${next}`} className="rounded-full px-3 py-2 text-sm font-bold text-ink-2 hover:bg-soft">
          로그인
        </Link>
        <Link href="/signup" className="hidden rounded-full bg-accent px-3.5 py-2 text-sm font-bold text-white hover:bg-accent/90 sm:block">
          회원가입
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
        aria-label={`내 계정 (${u.username})`}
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
            <Meta className="text-xs text-muted" items={[u.birthDate, u.age != null && `만 ${u.age}세`, u.gender && GENDERS[u.gender]]} />
          </div>
          <Link href="/interests" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            내 관심 ({acc.countries.length + acc.stocks.length})
          </Link>
          <Link href="/feed" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            관심 피드
          </Link>
          <Link href="/settings" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold hover:bg-soft">
            설정
          </Link>
          {u.role === "admin" && (
            <Link href="/admin" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2 text-sm font-semibold text-accent-2 hover:bg-soft">
              관리자 · 가입 승인
            </Link>
          )}
          <button
            onClick={async () => {
              setOpen(false);
              await logout();
              toast("로그아웃했습니다");
              router.refresh();
            }}
            className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-bad hover:bg-bad-soft"
          >
            로그아웃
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
  const { unread, lang, mode } = useApp();
  const acc = useAccount();
  // live 비회원(로그인 전·승인 대기): 메뉴·검색·알림·언어를 숨기고 로그인·회원가입만 (회원 전용 화면으로 가는 길을 열지 않는다)
  const guest = mode === "live" && acc.status !== "user";
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  // 검색은 이동만 한다 — 관심 등록은 검색 결과·상세 화면의 ☆로
  const search = (
    <SearchBox
      stocks="all"
      countries
      label="국가 · 종목 검색"
      placeholder="국가, 종목을 검색하세요… (예: 미국, 삼성전자, 애플)"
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
            세상을 한눈에, 더 가까이
            <span className="block text-[11px] text-muted">Explore the world. Understand the news.</span>
          </p>
          {!guest && (
          <nav aria-label="주요 메뉴" className="hidden h-full items-stretch gap-1 md:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`flex items-center border-b-2 px-3 text-[15px] font-bold transition ${
                  active(n.href) ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          )}
          {!guest && <div className="hidden min-w-0 flex-1 md:block lg:max-w-xl">{search}</div>}
          <div className="ml-auto flex items-center gap-1">
            {!guest && (
            <>
            <Link href="/notifications" className="relative grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-soft" aria-label={unread ? `알림 (안 읽음 ${unread}개)` : "알림"}>
              <Icon d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20a2 2 0 0 0 4 0" />
              {unread > 0 && (
                <span aria-hidden className="absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[10px] font-bold leading-[18px] text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <Link href="/settings" className="hidden items-center gap-1.5 rounded-full px-2 py-2 text-sm font-semibold text-ink-2 hover:bg-soft lg:flex" title="표시 언어 설정">
              <Flag code={lang === "en" ? "US" : "KR"} className="h-4 w-6" />
              {lang === "en" ? "English" : "한국어"}
            </Link>
            </>
            )}
            {mode === "demo" && <DemoBadge />}
            <AccountMenu />
          </div>
        </div>
        {!guest && <div className="px-4 pb-3 md:hidden">{search}</div>}
      </header>

      {/* 모바일 아래 탭 (시안) — 비회원에게는 없음 */}
      {!guest && (
      <nav aria-label="주요 메뉴" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active(n.href) ? "text-accent" : "text-muted"}`}>
            <Icon d={n.icon} />
            {n.label}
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
