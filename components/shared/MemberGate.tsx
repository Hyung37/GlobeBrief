"use client";
// 회원 전용 화면 잠금 (live, 2026-11-18 회원제). 비회원·승인 대기에게는 로그인 안내만 보인다.
// 화면만 가리는 것이 아니다 — 자료는 서버 API(requireMember)와 DB(RLS is_member)가 따로 막는다.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isPublicPath } from "@/lib/auth/member";
import { useAccount } from "@/lib/client/account";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import dynamic from "next/dynamic";
import { useApp } from "../providers/AppProvider";

// 비회원 첫 화면은 필요할 때만 받는다 (회원·시연 모드 화면에는 이 코드가 실리지 않게)
const GuestHome = dynamic(() => import("../brief/GuestHome").then((m) => m.GuestHome), {
  loading: () => <div className="skeleton mx-auto mt-4 h-96 max-w-md rounded-3xl" />,
});

export function MemberGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const acc = useAccount();
  const { t } = useApp();
  if (PUBLIC_DATA_MODE !== "live") return children; // 시연 모드(개발·자동 테스트)는 잠그지 않는다
  const home = pathname === "/";
  if (!home && isPublicPath(pathname)) return children;
  if (acc.status === "loading") return <div className="skeleton mx-auto mt-4 h-96 max-w-md rounded-3xl" />;
  if (acc.status === "user") return children;
  // 첫 화면: 로그인·회원가입 + 둘러보기 / 그 밖의 회원 전용 화면: 로그인 안내
  if (home) return <GuestHome />;
  return (
    <section className="mx-auto mt-4 max-w-md rounded-3xl bg-white p-6 text-center shadow-card sm:p-8">
      <p aria-hidden className="text-3xl">🔒</p>
      <h1 className="mt-2 text-xl font-extrabold">{t("회원 전용 화면입니다", "Members only")}</h1>
      <p className="mt-2 text-sm text-muted">
        {t(
          "뉴스·시세·AI 브리핑·관심 기능은 관리자 승인을 받은 회원만 쓸 수 있습니다.",
          "News, market prices, AI briefings and watchlists are available to members approved by an admin.",
        )}
      </p>
      <div className="mt-5 flex gap-2">
        <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="flex-1 rounded-xl bg-accent py-3 text-sm font-bold text-white">
          {t("로그인", "Log in")}
        </Link>
        <Link href="/signup" className="flex-1 rounded-xl bg-white py-3 text-sm font-bold text-accent ring-1 ring-line">
          {t("회원가입", "Sign up")}
        </Link>
      </div>
      <Link href="/" className="mt-4 inline-block text-xs text-muted underline">
        {t("첫 화면(둘러보기)으로", "Back to home (browse the globe)")}
      </Link>
    </section>
  );
}
