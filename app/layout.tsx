import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import { AppProvider } from "@/components/providers/AppProvider";
import { Header } from "@/components/shared/Header";

export const metadata: Metadata = {
  title: "GlobeBrief",
  description: "지구본으로 세계 뉴스와 증시를 탐색하고, 관심 대상과 연결된 소식을 근거와 함께 받아보는 서비스",
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body className="min-h-dvh">
        <AppProvider>
          <Header />
          <main className="mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
