"use client";
// 시세 표시 조각: 숫자 형식, 작은 추세선, 지수 타일, 관심 종목 줄
import Link from "next/link";
import { useId } from "react";
import { useApi } from "@/lib/client/hooks";
import type { Quote, QuoteDef } from "@/lib/quotes/types";
import { Meta } from "../shared/ui";
import { StarButton } from "./Star";

export const fmtNum = (n: number | null | undefined, d = 2) =>
  n == null ? "–" : n.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** 한국 종목은 원 단위 정수, 나머지(지수·달러·환율)는 소수 2자리 */
const decimals = (q: Pick<QuoteDef, "currency" | "kind">) => (q.currency === "KRW" && q.kind === "stock" ? 0 : 2);

export function fmtPrice(q: Pick<QuoteDef, "currency" | "kind">, n: number | null | undefined) {
  const v = fmtNum(n, decimals(q));
  if (n == null) return v;
  if (q.currency === "USD") return `$${v}`;
  if (q.currency === "KRW" && q.kind === "stock") return `${v}원`;
  return v;
}

export const fmtDay = (d: string | undefined) => (d ? `${d.slice(4, 6)}/${d.slice(6, 8)}` : "–");
export const fmtDate = (d: string | undefined) => (d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : "–");

/** 한국 관례: 상승 빨강 ▲, 하락 파랑 ▼ (색만으로 구분하지 않도록 기호도 붙인다) */
export function Change({ pct, abs, q, className = "" }: { pct: number | null; abs?: number | null; q?: Pick<QuoteDef, "currency" | "kind">; className?: string }) {
  if (pct == null) return <span className={`text-muted ${className}`}>–</span>;
  const tone = pct > 0 ? "text-rise" : pct < 0 ? "text-fall" : "text-muted";
  const mark = pct > 0 ? "▲" : pct < 0 ? "▼" : "";
  return (
    <span className={`font-semibold tabular-nums ${tone} ${className}`}>
      {abs != null && q ? `${mark} ${fmtNum(Math.abs(abs), decimals(q))} ` : mark}
      {abs != null && q ? "(" : ""}
      {pct > 0 ? "+" : ""}
      {fmtNum(pct)}%{abs != null && q ? ")" : ""}
    </span>
  );
}

/** 작은 추세선. 시작보다 끝이 높으면 빨강, 낮으면 파랑 */
export function Spark({ values, className = "h-10 w-full" }: { values: number[]; className?: string }) {
  const gid = useId();
  if (values.length < 2) return <div className={className} />;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 30 - ((v - lo) / span) * 28] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join("");
  const color = values.at(-1)! >= values[0] ? "var(--color-rise)" : "var(--color-fall)";
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.22} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line}L100,32L0,32Z`} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** 지수·환율 타일 (시안의 KOSPI · KRW/USD 칸) */
export function MarketTile({ q, label, href }: { q: Quote | undefined; label?: string; href?: string }) {
  const body = !q ? (
    <div className="skeleton mt-2 h-14 rounded-lg" />
  ) : q.error || !q.latest ? (
    <p className="mt-2 text-xs leading-snug text-bad" title={q.error?.hint}>
      불러오지 못함
      <span className="block text-muted">{q.error?.message}</span>
    </p>
  ) : (
    <>
      <p className="mt-1 text-xl font-extrabold tracking-tight tabular-nums">{fmtPrice(q, q.latest.close)}</p>
      <Change pct={q.latest.changePct} className="text-xs" />
      <Spark values={q.history.map((b) => b.close)} className="mt-1 h-9 w-full" />
      <p className="text-[11px] text-muted">
        {fmtDay(q.latest.date)} 종가{q.country === "US" && q.kind !== "fx" ? " (미국)" : ""}
        {q.warning ? " · 저장된 값" : ""}
      </p>
    </>
  );
  // 흰 카드 안에 놓이므로 또 하나의 카드(테두리+그림자)가 아니라 연한 칸으로 그린다
  const cls = "block rounded-xl bg-soft p-3 transition-colors hover:bg-accent-soft";
  const inner = (
    <>
      <p className="truncate text-xs font-semibold text-muted" title={label ?? q?.label}>
        {label ?? q?.label}
      </p>
      {body}
    </>
  );
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

export function useQuote(id: string) {
  const { state } = useApi<Quote>(`/api/quotes/item?id=${encodeURIComponent(id)}`);
  return state.status === "ok" ? state.data.data : state.status === "error" ? ({ error: { message: state.error.message, hint: "" } } as Partial<Quote>) : undefined;
}

export const stockHref = (id: string) => `/stock/${encodeURIComponent(id)}`;

/** 종목 한 줄: 이름 · 코드 · 추세선 · 종가 · 등락 · 별표. 누르면 종목 상세 화면 */
export function StockRow({ id }: { id: string }) {
  const q = useQuote(id);
  const [market, code] = id.split(":");
  const title = q?.alias ?? q?.name ?? code;
  return (
    <li className="flex items-center gap-1">
      <Link href={stockHref(id)} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-soft">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{title}</p>
          <Meta nowrap className="text-xs text-muted" items={[code, market === "US" ? "미국" : market, q?.alias && q.name]} />
        </div>
        {!q ? (
          <div className="skeleton h-8 w-28 rounded" />
        ) : q.error || !q.latest ? (
          <span className="max-w-40 truncate text-xs text-bad" title={q.error?.hint || q.error?.message}>
            {q.error?.message ?? "데이터 없음"}
          </span>
        ) : (
          <>
            <Spark values={(q.history ?? []).map((b) => b.close)} className="hidden h-8 w-16 sm:block" />
            <div className="w-28 text-right">
              <p className="text-sm font-bold tabular-nums">{fmtPrice(q as Quote, q.latest.close)}</p>
              <Change pct={q.latest.changePct} className="text-xs" />
            </div>
          </>
        )}
      </Link>
      <StarButton kind="stock" target={id} name={title} />
    </li>
  );
}

/** "준비 중" 빈 칸 — 가짜 데이터 대신 무엇이 언제 들어오는지 알려준다 */
export function Pending({ title, children, className = "" }: { title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-dashed border-line bg-soft/60 px-4 py-6 text-center ${className}`}>
      <p className="text-sm font-bold text-ink-2">{title}</p>
      {children && <p className="mt-1 text-xs leading-relaxed text-muted">{children}</p>}
    </div>
  );
}
