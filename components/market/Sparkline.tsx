"use client";
import { useId } from "react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";
import type { Bar, Instrument } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { useApp } from "../providers/AppProvider";

/** Compact daily-close trend for the country card. Never draws missing data as zero. */
export function Sparkline({ instrument, onOpen }: { instrument: Instrument; onOpen?: () => void }) {
  const { lang } = useApp();
  const gid = useId();
  const { state } = useApi<{ instrument: Instrument; bars: Bar[] }>(`/api/markets/${encodeURIComponent(instrument.id)}/history?range=3m`);
  const bars = state.status === "ok" ? state.data.data.bars : null;
  const first = bars?.[0]?.close;
  const last = bars?.at(-1)?.close;
  const up = first != null && last != null ? last >= first : true;

  return (
    <button onClick={onOpen} className="group flex w-full flex-col items-start gap-1 rounded-xl px-2 py-1 text-left hover:bg-soft" aria-label={`${instrument.name[lang]} 가격 흐름 자세히 보기`}>
      <span className="text-base font-bold text-ink">{instrument.name[lang]}</span>
      <div className="h-14 w-full">
        {state.status === "loading" && <div className="skeleton h-full w-full rounded" />}
        {state.status === "error" && <p className="text-xs text-bad">불러오지 못함</p>}
        {bars && bars.length === 0 && <p className="text-xs text-muted">저장된 가격 없음</p>}
        {bars && bars.length > 0 && (
          <ResponsiveContainer>
            <AreaChart data={bars} margin={{ top: 4, right: 2, bottom: 0, left: 2 }}>
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#1f6feb" stopOpacity={0.28} />
                  <stop offset="1" stopColor="#1f6feb" stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Area type="linear" dataKey="close" stroke="#1f6feb" strokeWidth={1.6} fill={`url(#${gid})`} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <span className="text-xs text-muted">
        {instrument.is_synthetic
          ? "가격 흐름 예시"
          : instrument.latest
            ? `${instrument.latest.trading_date} 종가 · ${up ? "3개월 상승" : "3개월 하락"}`
            : "종가 데이터 없음"}
      </span>
    </button>
  );
}
