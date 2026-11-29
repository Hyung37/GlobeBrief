"use client";
// 임시 비밀번호로 로그인한 회원에게 "지금 바꿔 주세요" (2026-11-29). 관리자가 재설정한 비밀번호는 메일로 오가 다른 사람이 알 수 있다.
// 로그인 후 화면은 늘 메인(2026-11-28 결정)이라 변경 화면으로 강제로 보내지 않고, 바꿀 때까지 모든 화면 위에 띄운다.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount } from "@/lib/client/account";
import { useApp } from "../providers/AppProvider";

export function TempPasswordBanner() {
  const acc = useAccount();
  const { t } = useApp();
  const pathname = usePathname();
  if (!acc.user?.tempPassword) return null;
  const onSettings = pathname === "/settings";
  return (
    <div role="alert" className="border-b border-warn/30 bg-warn-soft">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-sm">
        <p className="min-w-0 flex-1 font-semibold text-warn">
          {t(
            "관리자가 정해 준 임시 비밀번호로 로그인했습니다. 다른 사람이 알 수 있으니 지금 새 비밀번호로 바꿔 주세요.",
            "You logged in with a temporary password set by the admin. Others may know it, so change it now.",
          )}
        </p>
        {!onSettings && (
          <Link href="/settings#change-password" className="shrink-0 rounded-lg bg-warn px-3 py-1.5 text-xs font-bold text-white hover:bg-warn/90">
            {t("비밀번호 바꾸기", "Change password")}
          </Link>
        )}
      </div>
    </div>
  );
}
