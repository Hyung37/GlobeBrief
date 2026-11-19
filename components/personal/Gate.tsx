"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useApp } from "../providers/AppProvider";
import { StateBox } from "../shared/ui";

/** Personal pages need a session in live mode. Demo pages show their own "준비 중" states (no fake login). */
export function Gate({ children }: { children: ReactNode }) {
  const { mode, signedIn, t, lang } = useApp();
  if (mode === "live" && signedIn === null) return <StateBox kind="loading" title={t("로그인 확인 중", "Checking login")} />;
  if (mode === "live" && !signedIn)
    return (
      <StateBox kind="unsupported" title={t("로그인이 필요합니다", "Please log in")}>
        {lang === "en" ? (
          <>
            Public news is open to everyone. To use your feed and notifications, please{" "}
            <Link href="/login" className="text-accent underline">log in</Link>.
          </>
        ) : (
          <>
            공개 뉴스는 로그인 없이 볼 수 있습니다. 관심 피드·알림은{" "}
            <Link href="/login" className="text-accent underline">로그인</Link> 후 이용하세요.
          </>
        )}
      </StateBox>
    );
  return <>{children}</>;
}
