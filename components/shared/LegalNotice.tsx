"use client";
// 약관·처리방침 화면의 표시 언어별 머리말. 문서 본문은 한국어만 있다 (번역본이 법적 효력을 갖지 않도록).
import { useApp } from "@/components/providers/AppProvider";

/** 영어 화면에서만: 이 문서는 한국어로만 제공되며 한국어판이 기준이라는 안내 */
export function KoreanOnlyNotice() {
  const { lang } = useApp();
  if (lang !== "en") return null;
  return (
    <p role="note" lang="en" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-ink-2">
      This document is available in Korean only. The Korean version is the governing text.
    </p>
  );
}

/** 시행일 줄 */
export function EffectiveDate({ version }: { version: string }) {
  const { t } = useApp();
  return <p className="mt-1 text-xs text-muted">{t(`시행일 ${version}`, `Effective ${version}`)}</p>;
}
