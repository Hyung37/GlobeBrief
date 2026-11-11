"use client";
// 관심 등록 별표. 로그인 전이면 로그인 화면으로 보낸다.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setInterest, toast, useAccount } from "@/lib/client/account";
import { ApiClientError } from "@/lib/client/api";

/** 받침에 맞는 조사: 삼성전자를 · 애플을. 한글이 아니면 "을(를)" */
function objectParticle(word: string) {
  const last = word.trim().at(-1) ?? "";
  if (last < "가" || last > "힣") return `${word}을(를)`;
  return `${word}${(last.charCodeAt(0) - 0xac00) % 28 ? "을" : "를"}`;
}

interface Props {
  kind: "country" | "stock";
  target: string;
  /** 화면 읽기 프로그램용 이름 (예: "삼성전자") */
  name: string;
  /** pill: "☆ 관심 국가" 버튼 / icon: 별 아이콘만 */
  variant?: "pill" | "icon";
  className?: string;
}

export function StarButton({ kind, target, name, variant = "icon", className = "" }: Props) {
  const acc = useAccount();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const on = kind === "country" ? acc.hasCountry(target) : acc.hasStock(target);
  const what = kind === "country" ? "관심 국가" : "관심 종목";

  const click = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (acc.status === "loading" || busy) return;
    if (!acc.signedIn) {
      toast(`${what} 등록은 로그인 후 사용할 수 있습니다`);
      router.push(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    setBusy(true);
    try {
      await setInterest(kind, target, !on);
      toast(on ? `${objectParticle(name)} ${what}에서 뺐습니다` : `${objectParticle(name)} ${what}에 추가했습니다`);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "저장하지 못했습니다");
    } finally {
      setBusy(false);
    }
  };

  const star = (
    <svg aria-hidden viewBox="0 0 24 24" className={variant === "pill" ? "h-4 w-4" : "h-5 w-5"} fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />
    </svg>
  );

  return variant === "pill" ? (
    <button
      type="button"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={click}
      disabled={busy}
      aria-pressed={on}
      aria-label={`${name} ${what} ${on ? "해제" : "등록"}`}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition disabled:opacity-60 ${
        on ? "bg-amber-50 text-amber-600 ring-amber-300" : "bg-white text-ink-2 ring-line hover:text-amber-600 hover:ring-amber-300"
      } ${className}`}
    >
      {star}
      {what}
    </button>
  ) : (
    <button
      type="button"
      onMouseDown={(e) => {
        // 검색 목록에서 별을 눌러도 항목이 선택되지 않게
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={click}
      disabled={busy}
      aria-pressed={on}
      aria-label={`${name} ${what} ${on ? "해제" : "등록"}`}
      title={on ? `${what} 해제` : `${what} 등록`}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition disabled:opacity-60 ${
        on ? "text-amber-500 hover:bg-amber-50" : "text-muted hover:bg-soft hover:text-amber-500"
      } ${className}`}
    >
      {star}
    </button>
  );
}
