import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { AppProvider } from "@/components/providers/AppProvider";
import { TopBar } from "@/components/brief/TopBar";
import { LegalLinks } from "@/components/shared/LegalLinks";
import { MemberGate } from "@/components/shared/MemberGate";

export const metadata: Metadata = {
  title: "GlobeBrief",
  description: "지구본으로 세계 뉴스와 한국·미국 증시·환율을 탐색하고, 관심 대상과 연결된 소식을 근거와 함께 받아보는 서비스",
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh">
        <AppProvider>
          <TopBar />
          <main className="mx-auto w-full max-w-[1680px] px-4 pb-6 pt-4 md:pb-8">
            <MemberGate>{children}</MemberGate>
          </main>
          <footer className="mx-auto w-full max-w-[1680px] px-4 pb-24 text-xs text-muted md:pb-6">
            <LegalLinks className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3" />
          </footer>
        </AppProvider>
      </body>
    </html>
  );
}
