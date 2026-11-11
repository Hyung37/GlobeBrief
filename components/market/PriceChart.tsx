"use client";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Bar, Instrument } from "@/lib/contracts/domain";
import type { HistoryRange } from "@/lib/repositories/types";
import { useApi } from "@/lib/client/hooks";
import { articleMarker } from "@/lib/market/timing";
import { formatDateTime, formatPrice, providerLabel } from "@/lib/client/format";
import { useApp } from "../providers/AppProvider";
import { Meta, StateBox, SyntheticBadge } from "../shared/ui";

const RANGES: HistoryRange[] = ["1m", "3m", "1y"];

/** Daily closes with an optional article marker (FR-11, TRD §10.4). */
export function PriceChart({ instrumentId, articleAt }: { instrumentId: string; articleAt?: string | null }) {
  const { lang } = useApp();
  const [range, setRange] = useState<HistoryRange>("3m");
  const { state, reload } = useApi<{ instrument: Instrument; bars: Bar[] }>(
    `/api/markets/${encodeURIComponent(instrumentId)}/history?range=${range}`,
  );

  if (state.status === "loading" || state.status === "idle") return <StateBox kind="loading" title="가격 불러오는 중" />;
  if (state.status === "error") return <StateBox kind="error" title="가격 정보를 불러오지 못했습니다" onRetry={reload}>{state.error.message}</StateBox>;

  const { instrument: inst, bars } = state.data.data;
  const marker = articleAt !== undefined ? articleMarker(articleAt, bars, inst.exchange_timezone) : null;

  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            {inst.name[lang]} <span className="text-sm text-muted">{inst.exchange}:{inst.symbol}</span>
          </p>
          {inst.note && <p className="text-xs text-warn">{inst.note[lang]}</p>}
          <Meta
            className="text-xs text-muted"
            items={[
              `일별 종가(${inst.price_basis === "close_adjusted" ? "수정주가" : "비수정"})`,
              inst.currency,
              `거래소 시간대 ${inst.exchange_timezone}`,
              `제공: ${providerLabel(inst.provider)}`,
            ]}
          />
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="기간">
          {inst.is_synthetic && <SyntheticBadge />}
          {RANGES.map((r) => (
            <button
              key={r}
              aria-pressed={r === range}
              onClick={() => setRange(r)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${r === range ? "bg-accent text-white" : "bg-soft text-ink-2 ring-1 ring-line"}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {bars.length === 0 ? (
        <div className="mt-3">
          <StateBox kind="empty" title="저장된 가격이 없습니다">값이 없을 때 0으로 그리지 않습니다.</StateBox>
        </div>
      ) : (
        <div className="mt-2 h-56 w-full">
          <ResponsiveContainer>
            <LineChart data={bars} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-line)" strokeDasharray="3 3" />
              <XAxis dataKey="trading_date" tick={{ fill: "var(--color-muted)", fontSize: 11 }} minTickGap={32} />
              <YAxis domain={["auto", "auto"]} tick={{ fill: "var(--color-muted)", fontSize: 11 }} width={64} tickFormatter={(v: number) => v.toLocaleString()} />
              <Tooltip
                contentStyle={{ background: "var(--color-card)", border: "1px solid var(--color-line)", borderRadius: 10 }}
                labelFormatter={(l) => `거래일 ${l}`}
                formatter={(v) => [formatPrice(Number(v), inst.currency, lang), "종가"]}
              />
              {/* Daily data: no dots that would suggest intraday points. */}
              <Line type="linear" dataKey="close" stroke="var(--color-accent)" dot={false} strokeWidth={1.6} isAnimationActive={false} />
              {marker?.kind === "on_bar" && (
                <ReferenceLine x={marker.local_date} stroke="var(--color-warn)" strokeDasharray="4 3" label={{ value: "기사", fill: "var(--color-warn)", fontSize: 11, position: "top" }} />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {inst.latest && (
        <p className="mt-1 text-xs text-muted">
          최신 종가 {formatPrice(inst.latest.close, inst.currency, lang)} ({inst.latest.trading_date} 기준, 수집 {formatDateTime(inst.latest.fetched_at, "Asia/Seoul", lang)})
        </p>
      )}
      {marker && (
        <p className="mt-1 text-xs text-warn">
          {marker.kind === "on_bar" &&
            `기사 시점: 거래소 현지 ${marker.local_date}${marker.after_close ? " 장 마감 후 발표. 해당일 종가에는 반영되지 않았을 수 있습니다." : " 거래일."}`}
          {marker.kind === "non_trading" &&
            `기사 시점(${marker.local_date})은 휴장일/거래일 아님. 표시하지 않음. 다음 거래일: ${marker.next_trading_date ?? "범위 밖"}.`}
          {marker.kind === "outside" && `기사 시점(${marker.local_date})이 차트 기간 ${marker.side === "before" ? "이전" : "이후"}이라 표시하지 않습니다.`}
          {marker.kind === "none" && (marker.reason === "no_published_at" ? "기사 발행 시각을 알 수 없어 차트에 표시하지 않습니다." : "")}
        </p>
      )}
      <p className="mt-1 text-[11px] text-muted">뉴스 시점과 가격 변동의 시간적 일치는 인과관계를 뜻하지 않습니다. 투자 판단용이 아닙니다.</p>
    </div>
  );
}
