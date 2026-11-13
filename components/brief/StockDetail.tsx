"use client";
// 종목 상세 화면: 큰 가격 그래프 + 주요 수치 + 일별 가격표. 지수·환율도 같은 화면으로 본다.
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApi } from "@/lib/client/hooks";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import type { Quote, QuoteBar } from "@/lib/quotes/types";
import { Flag } from "../shared/Flag";
import { Meta } from "../shared/ui";
import { Change, fmtDate, fmtNum, fmtPrice, Pending } from "./market";
import { StarButton } from "./Star";

const RANGES = [
  { days: 20, label: "1개월" },
  { days: 60, label: "3개월" },
] as const;

const won = (n: number | null | undefined) =>
  n == null ? "–" : n >= 1e12 ? `${fmtNum(n / 1e12)}조원` : n >= 1e8 ? `${fmtNum(n / 1e8, 0)}억원` : `${fmtNum(n, 0)}원`;

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-lg font-extrabold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function BigChart({ q, bars }: { q: Quote; bars: QuoteBar[] }) {
  const gid = useId();
  const up = bars.length > 1 ? bars.at(-1)!.close >= bars[0].close : true;
  const color = up ? "var(--color-rise)" : "var(--color-fall)";
  const data = bars.map((b) => ({ ...b, label: `${b.date.slice(4, 6)}/${b.date.slice(6, 8)}` }));
  return (
    <div className="h-[360px] w-full sm:h-[420px]">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 12, right: 8, bottom: 4, left: 8 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity={0.25} />
              <stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--color-muted)" }} tickLine={false} axisLine={false} minTickGap={28} />
          <YAxis
            orientation="right"
            domain={["auto", "auto"]}
            tick={{ fontSize: 12, fill: "var(--color-muted)" }}
            tickLine={false}
            axisLine={false}
            width={72}
            tickFormatter={(v: number) => fmtNum(v, q.currency === "KRW" && q.kind === "stock" ? 0 : v >= 1000 ? 0 : 2)}
          />
          <Tooltip
            cursor={{ stroke: "var(--color-muted)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const b = active ? (payload?.[0]?.payload as QuoteBar | undefined) : undefined;
              if (!b) return null;
              return (
                <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-panel">
                  <p className="text-xs text-muted">{fmtDate(b.date)}</p>
                  <p className="font-extrabold tabular-nums">{fmtPrice(q, b.close)}</p>
                  <Change pct={b.changePct} abs={b.change} q={q} className="text-xs" />
                </div>
              );
            }}
          />
          <Area type="linear" dataKey="close" stroke={color} strokeWidth={2} fill={`url(#${gid})`} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--color-card)" }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StockDetail({ id }: { id: string }) {
  const [days, setDays] = useState<20 | 60>(60);
  const { state, reload } = useApi<Quote>(`/api/quotes/item?id=${encodeURIComponent(id)}&days=${days}`);
  const q = state.status === "ok" ? state.data.data : null;
  const country = q?.country ?? (id.startsWith("US:") ? "US" : "KR");
  const countryName = COUNTRY_BY_CODE.get(country)?.name_ko ?? country;
  const title = q ? (q.kind === "stock" ? (q.alias ?? q.name ?? q.code) : q.label) : id.split(":").at(-1);
  const subtitle: ReactNode[] = q
    ? q.kind === "stock"
      ? [q.code, q.market === "US" ? "미국" : q.market, q.alias && q.name]
      : q.kind === "fx"
        ? ["환율", "1달러당 원"]
        : ["지수", q.name && q.name !== q.label && q.name]
    : [];
  const bars = q?.history ?? [];
  const hi = bars.length ? Math.max(...bars.map((b) => b.high ?? b.close)) : null;
  const lo = bars.length ? Math.min(...bars.map((b) => b.low ?? b.close)) : null;
  const periodPct = bars.length > 1 ? ((bars.at(-1)!.close - bars[0].close) / bars[0].close) * 100 : null;
  const usDate = q?.country === "US" && q.kind !== "fx";

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link href={`/?country=${country}&tab=market`} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-2 hover:text-accent">
        <span aria-hidden>←</span>
        <Flag code={country} className="h-4 w-6" />
        {countryName} 지구본으로
      </Link>

      {/* 머리: 이름 · 관심 · 가격 */}
      <section className="rounded-3xl bg-white p-5 shadow-card sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="truncate text-3xl font-extrabold tracking-tight">{title}</h1>
              {q?.kind === "stock" && <StarButton kind="stock" target={q.id} name={title ?? q.code} variant="pill" />}
            </div>
            <Meta className="mt-1 text-sm text-muted" items={subtitle} />
          </div>
          {q?.latest && (
            <div className="text-right">
              <p className="text-4xl font-extrabold tracking-tight tabular-nums">{fmtPrice(q, q.latest.close)}</p>
              <Change pct={q.latest.changePct} abs={q.latest.change} q={q} className="text-base" />
              <p className="mt-1 text-xs text-muted">
                {fmtDate(q.latest.date)} 종가{usDate ? " (미국 거래일)" : ""} · 일별 종가, 실시간 아님
              </p>
            </div>
          )}
        </div>

        {state.status === "error" ? (
          <div className="mt-6">
            <Pending title="종목 정보를 불러오지 못했습니다">{state.error.message}</Pending>
            <button onClick={reload} className="mt-3 rounded-full px-4 py-2 text-sm font-bold ring-1 ring-line hover:bg-soft">
              다시 시도
            </button>
          </div>
        ) : !q ? (
          <div className="mt-6 space-y-3">
            <div className="skeleton h-[360px] rounded-2xl" />
            <p className="text-center text-xs text-muted">처음 보는 기간은 KRX에서 날짜별로 받아 30초 정도 걸릴 수 있습니다.</p>
          </div>
        ) : q.error || !q.latest ? (
          <div className="mt-6">
            <Pending title="데이터를 받지 못했습니다">
              {q.error?.message}
              {q.error?.hint && <span className="block">{q.error.hint}</span>}
            </Pending>
          </div>
        ) : (
          <>
            {q.warning && <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">새로 받지 못해 저장된 값을 보여줍니다. {q.warning.message}</p>}
            <div className="mt-6 flex items-center justify-between">
              <h2 className="text-lg font-extrabold">가격 흐름</h2>
              <div role="group" aria-label="기간" className="flex rounded-full bg-soft p-1">
                {RANGES.map((r) => (
                  <button
                    key={r.days}
                    onClick={() => setDays(r.days)}
                    aria-pressed={days === r.days}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${days === r.days ? "bg-white text-accent shadow-card" : "text-muted hover:text-ink"}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3">
              <BigChart q={q} bars={bars} />
            </div>
          </>
        )}
      </section>

      {q?.latest && !q.error && (
        <>
          {/* 주요 수치 */}
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="시가" value={fmtPrice(q, q.latest.open)} />
            <Stat label="고가" value={fmtPrice(q, q.latest.high)} />
            <Stat label="저가" value={fmtPrice(q, q.latest.low)} />
            {q.kind === "fx" ? <Stat label="전일 대비" value={<Change pct={q.latest.changePct} abs={q.latest.change} q={q} />} /> : <Stat label="거래량" value={fmtNum(q.latest.volume, 0)} sub={q.kind === "stock" ? "주" : undefined} />}
            {q.country === "KR" && q.kind !== "fx" && <Stat label="거래대금" value={won(q.latest.value)} />}
            {q.country === "KR" && q.kind === "stock" && <Stat label="시가총액" value={won(q.latest.marketCap)} />}
            <Stat label={`기간 최고 (${days === 20 ? "1개월" : "3개월"})`} value={fmtPrice(q, hi)} />
            <Stat label={`기간 최저 (${days === 20 ? "1개월" : "3개월"})`} value={fmtPrice(q, lo)} />
            <Stat label="기간 등락률" value={<Change pct={periodPct == null ? null : +periodPct.toFixed(2)} />} sub={bars.length ? `${fmtDate(bars[0].date)} 종가 대비` : undefined} />
          </section>

          {/* 일별 가격표 */}
          <section className="rounded-3xl bg-white p-5 shadow-card sm:p-7">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold">일별 가격</h2>
              <p className="text-xs text-muted">
                최근 {bars.length}거래일 · 출처 {q.country === "US" || q.kind === "fx" ? "Alpha Vantage" : "KRX Open API"}
              </p>
            </div>
            <div className="mt-3 max-h-[560px] overflow-auto rounded-2xl border border-line">
              <table className="w-full min-w-[640px] text-sm tabular-nums">
                <thead className="sticky top-0 bg-soft text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">날짜</th>
                    <th className="px-4 py-2.5 text-right font-semibold">종가</th>
                    <th className="px-4 py-2.5 text-right font-semibold">전일 대비</th>
                    <th className="px-4 py-2.5 text-right font-semibold">시가</th>
                    <th className="px-4 py-2.5 text-right font-semibold">고가</th>
                    <th className="px-4 py-2.5 text-right font-semibold">저가</th>
                    {q.kind !== "fx" && <th className="px-4 py-2.5 text-right font-semibold">거래량</th>}
                  </tr>
                </thead>
                <tbody>
                  {bars
                    .slice()
                    .reverse()
                    .map((b) => (
                      <tr key={b.date} className="border-t border-line hover:bg-soft/60">
                        <td className="px-4 py-2.5 text-left">{fmtDate(b.date)}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{fmtPrice(q, b.close)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Change pct={b.changePct} abs={b.change} q={q} className="text-xs" />
                        </td>
                        <td className="px-4 py-2.5 text-right">{fmtPrice(q, b.open)}</td>
                        <td className="px-4 py-2.5 text-right">{fmtPrice(q, b.high)}</td>
                        <td className="px-4 py-2.5 text-right">{fmtPrice(q, b.low)}</td>
                        {q.kind !== "fx" && <td className="px-4 py-2.5 text-right">{fmtNum(b.volume, 0)}</td>}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
