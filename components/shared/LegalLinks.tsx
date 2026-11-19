"use client";
import Link from "next/link";
import { useApp } from "@/components/providers/AppProvider";

/** 이용약관 · 개인정보 처리방침(눈에 띄게 굵게 — 개인정보위 작성 지침) · 출처·오픈소스 */
export const LEGAL_LINKS = [
  { href: "/terms", label: { ko: "이용약관", en: "Terms of Service" } },
  { href: "/privacy", label: { ko: "개인정보 처리방침", en: "Privacy Policy" }, strong: true },
  { href: "/credits", label: { ko: "자료 출처·오픈소스", en: "Data sources & open source" } },
] as const;

export function LegalLinks({ className = "" }: { className?: string }) {
  const { t } = useApp();
  return (
    <nav aria-label={t("약관·정책", "Terms and policies")} className={className}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={"strong" in l ? "font-bold hover:underline" : "hover:underline"}>
          {t(l.label.ko, l.label.en)}
        </Link>
      ))}
    </nav>
  );
}
