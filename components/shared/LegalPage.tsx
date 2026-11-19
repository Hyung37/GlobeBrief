import type { ReactNode } from "react";
import { POLICY_VERSION } from "@/lib/legal/policy";
import { EffectiveDate, KoreanOnlyNotice } from "./LegalNotice";

/**
 * 약관·처리방침·출처 화면 공통 틀 (읽기 쉬운 폭, 조항 제목, 표).
 * 약관·처리방침 본문은 한국어로만 둔다 — 영어 화면에는 "한국어판이 기준" 안내를 띄운다.
 * 표시 언어로 번역된 화면(출처·오픈소스)은 `koreanOnly={false}`.
 */
export function LegalPage({ title, children, dated = true, koreanOnly = true }: { title: string; children: ReactNode; dated?: boolean; koreanOnly?: boolean }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 rounded-2xl bg-white p-5 text-sm leading-relaxed shadow-[var(--shadow-card)] sm:p-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        {dated && <EffectiveDate version={POLICY_VERSION} />}
      </header>
      {koreanOnly && <KoreanOnlyNotice />}
      {children}
    </article>
  );
}

export function Clause({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-xs">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="border-b border-line bg-soft px-2.5 py-2 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={`border-b border-line px-2.5 py-2 align-top ${j === 0 ? "whitespace-nowrap font-semibold" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const ul = "list-disc space-y-1 pl-5";
