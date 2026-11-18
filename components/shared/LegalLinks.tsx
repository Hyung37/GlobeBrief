import Link from "next/link";

/** 이용약관 · 개인정보 처리방침(눈에 띄게 굵게 — 개인정보위 작성 지침) · 출처·오픈소스 */
export const LEGAL_LINKS = [
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보 처리방침", strong: true },
  { href: "/credits", label: "자료 출처·오픈소스" },
] as const;

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav aria-label="약관·정책" className={className}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={"strong" in l ? "font-bold hover:underline" : "hover:underline"}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
