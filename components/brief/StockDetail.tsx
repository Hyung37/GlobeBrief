"use client";
// 종목 상세 화면: 큰 가격 그래프 + 주요 수치 + 일별 가격표. 지수·환율도 같은 화면으로 본다.
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Lang } from "@/lib/contracts/ai";
import { useApi } from "@/lib/client/hooks";
import { countryName } from "@/lib/countries";
import { quoteLabel, type Quote, type QuoteBar } from "@/lib/quotes/types";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { Meta } from "../shared/ui";
import { Change, fmtDate, fmtNum, fmtPrice, marketName, Pending, quoteErrorText, quoteHint, quoteWarningText, staleSentence, stockTitle } from "./market";
import { StarButton } from "./Star";

const RANGES = [
  { days: 20, label: { ko: "1개월", en: "1M" } },
  { days: 60, label: { ko: "3개월", en: "3M" } },
] as const;

/** 원화 큰 금액: 한국어는 조원·억원, 영어는 ₩ + T(조)·B(10억)·M(백만) */
const won = (n: number | null | undefined, lang: Lang) =>
  n == null
    ? "–"
    : lang === "en"
      ? n >= 1e12
        ? `₩${fmtNum(n / 1e12, 2, lang)}T`
        : n >= 1e9
          ? `₩${fmtNum(n / 1e9, 1, lang)}B`
          : n >= 1e6
            ? `₩${fmtNum(n / 1e6, 0, lang)}M`
            : `₩${fmtNum(n, 0, lang)}`
      : n >= 1e12
        ? `${fmtNum(n / 1e12)}조원`
        : n >= 1e8
          ? `${fmtNum(n / 1e8, 0)}억원`
          : `${fmtNum(n, 0)}원`;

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
  const { lang } = useApp();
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
            tickFormatter={(v: number) => fmtNum(v, q.currency === "KRW" && q.kind === "stock" ? 0 : v >= 1000 ? 0 : 2, lang)}
          />
          <Tooltip
            cursor={{ stroke: "var(--color-muted)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const b = active ? (payload?.[0]?.payload as QuoteBar | undefined) : undefined;
              if (!b) return null;
              return (
                <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-panel">
                  <p className="text-xs text-muted">{fmtDate(b.date)}</p>
                  <p className="font-extrabold tabular-nums">{fmtPrice(q, b.close, lang)}</p>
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
  const { t, lang, errorText } = useApp();
  const [days, setDays] = useState<20 | 60>(60);
  const { state, reload } = useApi<Quote>(`/api/quotes/item?id=${encodeURIComponent(id)}&days=${days}`);
  const fresh = state.status === "ok" ? state.data.data : null;
  // 기간을 바꾸는 동안에는 직전 결과를 그대로 보여 준다 (차트·기간 버튼·포커스 유지). 다른 종목 것은 쓰지 않는다
  const [kept, setKept] = useState<Quote | null>(null);
  if (fresh && fresh !== kept) setKept(fresh);
  const q = fresh ?? (state.status === "loading" && kept?.id === id ? kept : null);
  const switching = !fresh && !!q;
  const country = q?.country ?? (id.startsWith("US:") ? "US" : "KR");
  const cName = countryName(country, lang);
  const title = q ? (q.kind === "stock" ? stockTitle(q, q.code, lang) : quoteLabel(q, lang)) : id.split(":").at(-1);
  const subtitle: ReactNode[] = q
    ? q.kind === "stock"
      ? [q.code, marketName(q.market, lang), lang !== "en" && q.alias && q.name]
      : q.kind === "fx"
        ? [t("환율", "Exchange rate"), t("1달러당 원", "KRW per USD")]
        : [t("지수", "Index"), q.name && q.name !== q.label && q.name !== q.label_en && q.name]
    : [];
  const price = (n: number | null | undefined) => (q ? fmtPrice(q, n, lang) : "–");
  const rangeLabel = days === 20 ? t("1개월", "1M") : t("3개월", "3M");
  const hint = quoteHint(q?.error, lang);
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
        {t(`${cName} 지구본으로`, `Back to ${cName} on the globe`)}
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
              <p className="text-4xl font-extrabold tracking-tight tabular-nums">{price(q.latest.close)}</p>
              <Change pct={q.latest.changePct} abs={q.latest.change} q={q} className="text-base" />
              <p className="mt-1 text-xs text-muted">
                {t(
                  `${fmtDate(q.latest.date)} 종가${usDate ? " (미국 거래일)" : ""} · 일별 종가, 실시간 아님`,
                  `Close ${fmtDate(q.latest.date)}${usDate ? " (US trading day)" : ""} · daily close, not real-time`,
                )}
              </p>
            </div>
          )}
        </div>

        {state.status === "error" ? (
          <div className="mt-6">
            <Pending title={t("종목 정보를 불러오지 못했습니다", "Couldn't load this stock")}>
              {errorText(state.error, "종목 정보를 불러오지 못했습니다.", "Please try again.")}
            </Pending>
            <button onClick={reload} className="mt-3 rounded-full px-4 py-2 text-sm font-bold ring-1 ring-line hover:bg-soft">
              {t("다시 시도", "Try again")}
            </button>
          </div>
        ) : !q ? (
          <div className="mt-6 space-y-3">
            <div className="skeleton h-[360px] rounded-2xl" />
            <p className="text-center text-xs text-muted">
              {t(
                "처음 보는 기간은 KRX에서 날짜별로 받아 30초 정도 걸릴 수 있습니다.",
                "A new period is fetched from KRX day by day and can take about 30 seconds.",
              )}
            </p>
          </div>
        ) : q.error || !q.latest ? (
          <div className="mt-6">
            <Pending title={t("데이터를 받지 못했습니다", "No data received")}>
              {quoteErrorText(q.error, lang)}
              {hint && <span className="block">{hint}</span>}
            </Pending>
          </div>
        ) : (
          <>
            {q.warning && (
              <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
                <span className="font-semibold">{staleSentence(q, q.latest.date, lang)}</span>
                {lang !== "en" && <span className="block">{quoteWarningText(q.warning, lang)}</span>}
              </p>
            )}
            <div className="mt-6 flex items-center justify-between">
              <h2 className="text-lg font-extrabold">{t("가격 흐름", "Price trend")}</h2>
              <div role="group" aria-label={t("기간", "Period")} aria-busy={switching} className="flex items-center rounded-full bg-soft p-1">
                {switching && <span className="px-2 text-xs text-muted">{t("불러오는 중…", "Loading…")}</span>}
                {RANGES.map((r) => (
                  <button
                    key={r.days}
                    onClick={() => setDays(r.days)}
                    aria-pressed={days === r.days}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${days === r.days ? "bg-white text-accent shadow-card" : "text-muted hover:text-ink"}`}
                  >
                    {r.label[lang]}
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
            <Stat label={t("시가", "Open")} value={price(q.latest.open)} />
            <Stat label={t("고가", "High")} value={price(q.latest.high)} />
            <Stat label={t("저가", "Low")} value={price(q.latest.low)} />
            {q.kind === "fx" ? (
              <Stat label={t("전일 대비", "Change")} value={<Change pct={q.latest.changePct} abs={q.latest.change} q={q} />} />
            ) : (
              <Stat label={t("거래량", "Volume")} value={fmtNum(q.latest.volume, 0, lang)} sub={q.kind === "stock" ? t("주", "shares") : undefined} />
            )}
            {q.country === "KR" && q.kind !== "fx" && <Stat label={t("거래대금", "Trading value")} value={won(q.latest.value, lang)} />}
            {q.country === "KR" && q.kind === "stock" && <Stat label={t("시가총액", "Market cap")} value={won(q.latest.marketCap, lang)} />}
            <Stat label={t(`기간 최고 (${rangeLabel})`, `Period high (${rangeLabel})`)} value={price(hi)} />
            <Stat label={t(`기간 최저 (${rangeLabel})`, `Period low (${rangeLabel})`)} value={price(lo)} />
            <Stat
              label={t("기간 등락률", "Period change")}
              value={<Change pct={periodPct == null ? null : +periodPct.toFixed(2)} />}
              sub={bars.length ? t(`${fmtDate(bars[0].date)} 종가 대비`, `vs. close on ${fmtDate(bars[0].date)}`) : undefined}
            />
          </section>

          {/* 일별 가격표 */}
          <section className="rounded-3xl bg-white p-5 shadow-card sm:p-7">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-extrabold">{t("일별 가격", "Daily prices")}</h2>
              <p className="text-xs text-muted">
                {t(`최근 ${bars.length}거래일 · 출처 `, `Last ${bars.length} trading days · Source: `)}
                {q.country === "US" || q.kind === "fx" ? "Alpha Vantage" : "KRX Open API"}
              </p>
            </div>
            <div className="mt-3 max-h-[560px] overflow-auto rounded-2xl border border-line">
              <table className="w-full min-w-[640px] text-sm tabular-nums">
                <thead className="sticky top-0 bg-soft text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">{t("날짜", "Date")}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{t("종가", "Close")}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{t("전일 대비", "Change")}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{t("시가", "Open")}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{t("고가", "High")}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{t("저가", "Low")}</th>
                    {q.kind !== "fx" && <th className="px-4 py-2.5 text-right font-semibold">{t("거래량", "Volume")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {bars
                    .slice()
                    .reverse()
                    .map((b) => (
                      <tr key={b.date} className="border-t border-line hover:bg-soft/60">
                        <td className="px-4 py-2.5 text-left">{fmtDate(b.date)}</td>
                        <td className="px-4 py-2.5 text-right font-bold">{price(b.close)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Change pct={b.changePct} abs={b.change} q={q} className="text-xs" />
                        </td>
                        <td className="px-4 py-2.5 text-right">{price(b.open)}</td>
                        <td className="px-4 py-2.5 text-right">{price(b.high)}</td>
                        <td className="px-4 py-2.5 text-right">{price(b.low)}</td>
                        {q.kind !== "fx" && <td className="px-4 py-2.5 text-right">{fmtNum(b.volume, 0, lang)}</td>}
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
