"use client";
// 시장 화면 맨 위 "장 전 AI 예측" (2026-12-01, 회원 전용). 예측은 예약 작업이 장 시작 전에 저장하고 종가가 나오면 채점한다
// (services/ai/app/predict.py). 이 화면은 저장된 결과를 읽기만 한다 — 장 시작 전에 저장된(유효한) 예측만 온다.
// 실험 기능이며 투자 조언이 아니다. 적중 수는 건수와 함께 작게, 표본이 적으면 성능을 판단할 수 없다고 밝힌다.
import Link from "next/link";
import type { Lang } from "@/lib/contracts/ai";
import type { PredictionView } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { localeOf } from "@/lib/i18n";
import { leadText, PREDICTION_INSTRUMENTS, predictionOutcome, scoreSummary, splitPredictions, type PredictionOutcome } from "@/lib/predictions";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { Chip, StateBox } from "../shared/ui";
import { Pending } from "./market";

const WEEKDAY: Record<Lang, string[]> = { ko: ["일", "월", "화", "수", "목", "금", "토"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
/** "12/1(월)" — 대상 날짜는 그 시장의 날짜(YYYY-MM-DD)라 시간대를 바꾸지 않는다 */
const dayLabel = (d: string, lang: Lang) => {
  const [, m, day] = d.split("-").map(Number);
  const w = WEEKDAY[lang][new Date(`${d}T00:00:00Z`).getUTCDay()];
  return lang === "en" ? `${w} ${m}/${day}` : `${m}/${day}(${w})`;
};

function OutcomeChip({ o, lang }: { o: PredictionOutcome; lang: Lang }) {
  const en = lang === "en";
  if (o === "hit") return <Chip tone="blue">{en ? "✓ Correct" : "✓ 적중"}</Chip>;
  if (o === "miss") return <Chip tone="bad">{en ? "✗ Missed" : "✗ 빗나감"}</Chip>;
  if (o === "flat") return <Chip tone="gray">{en ? "Unchanged — not counted" : "보합 — 집계 제외"}</Chip>;
  if (o === "closed") return <Chip tone="gray">{en ? "Market closed" : "휴장 — 채점 없음"}</Chip>;
  return <Chip tone="warn">{en ? "Awaiting close" : "채점 대기"}</Chip>;
}

const upTone = (p: PredictionView) => (p.direction === "up" ? "text-rise" : "text-fall");
const dirText = (dir: "up" | "down" | "flat" | null, lang: Lang) =>
  dir === "up" ? (lang === "en" ? "Up" : "상승") : dir === "down" ? (lang === "en" ? "Down" : "하락") : dir === "flat" ? (lang === "en" ? "Flat" : "보합") : "–";

function PredictionCard({ p }: { p: PredictionView }) {
  const { t, lang } = useApp();
  const o = predictionOutcome(p);
  return (
    <article className="flex flex-col gap-2 rounded-2xl bg-soft p-4" aria-label={t(`${p.instrument_name.ko} 예측`, `${p.instrument_name.en} forecast`)}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-bold">{p.instrument_name[lang]}</h4>
        <OutcomeChip o={o} lang={lang} />
      </div>
      <p className="text-sm">
        {t("상승 가능성", "Chance of rising")} <b className={`text-2xl font-extrabold tabular-nums ${upTone(p)}`}>{Math.round(p.prob_up)}%</b>
      </p>
      {/* 상승 확률 막대 (50% 기준선) */}
      <div className="relative h-2 overflow-hidden rounded-full bg-white ring-1 ring-line" role="img" aria-label={t(`상승 가능성 ${Math.round(p.prob_up)}%`, `${Math.round(p.prob_up)}% chance of rising`)}>
        <div className={`h-full rounded-full ${p.direction === "up" ? "bg-rise" : "bg-fall"}`} style={{ width: `${p.prob_up}%` }} />
        <div className="absolute inset-y-0 left-1/2 w-px bg-ink/30" />
      </div>
      <p className={`text-xs font-semibold ${upTone(p)}`}>
        {p.direction === "up" ? t("▲ 상승 쪽 예측", "▲ Leaning up") : t("▼ 하락 쪽 예측", "▼ Leaning down")}
        {o !== "awaiting" && o !== "closed" && <span className="ml-1.5 font-normal text-muted">· {t("실제", "Actual")} {dirText(p.actual_direction, lang)}</span>}
      </p>
      {p.rationale[lang] && <p className="text-xs leading-relaxed text-ink-2">{p.rationale[lang]}</p>}
      {p.evidence.length > 0 ? (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-accent">{t(`참고 기사 ${p.evidence.length}건`, `${p.evidence.length} referenced articles`)}</summary>
          <ul className="mt-1.5 space-y-1">
            {p.evidence.map((a) => (
              <li key={a.id}>
                <Link href={`/news/${a.id}`} className="line-clamp-1 text-ink-2 underline-offset-2 hover:text-accent hover:underline">
                  {a.title[lang]}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="text-xs text-muted">{t("참고 기사 없음 — 가격 흐름 위주 예측", "No articles referenced — price-based")}</p>
      )}
    </article>
  );
}

function MarketGroup({ market, latest }: { market: "KR" | "US"; latest: Map<string, PredictionView> }) {
  const { t, lang, timezone } = useApp();
  const items = PREDICTION_INSTRUMENTS.filter((x) => x.market === market).map((x) => latest.get(x.id)).filter((p): p is PredictionView => !!p);
  const first = items[0];
  const time = (iso: string) => new Intl.DateTimeFormat(localeOf(lang), { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timezone }).format(new Date(iso));
  return (
    <div>
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-base font-extrabold">
        <Flag code={market} className="h-4 w-6" />
        {market === "KR" ? t("한국", "Korea") : t("미국", "US")}
        {first && (
          <span className="text-sm font-semibold text-muted">
            · {t(`${dayLabel(first.target_date, lang)} 예측`, `Forecast for ${dayLabel(first.target_date, lang)}`)} · {t(`${time(first.created_at)} 저장`, `saved ${time(first.created_at)}`)} ·{" "}
            {leadText(first.created_at, first.market_open_at, lang)}
          </span>
        )}
      </h3>
      {items.length ? (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {items.map((p) => (
            <PredictionCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted">{t("최근 저장된 예측이 없습니다.", "No recent forecasts.")}</p>
      )}
    </div>
  );
}

export function PredictionsPanel() {
  const { t, lang, mode, errorText } = useApp();
  const { state, reload } = useApi<PredictionView[]>("/api/predictions?days=21");
  const list = state.status === "ok" ? state.data.data : [];
  const { latest, past } = splitPredictions(list);
  const summary = scoreSummary(list);

  return (
    <section aria-labelledby="pred-title" className="rounded-3xl bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="pred-title" className="text-xl font-extrabold">
          {t("장 전 AI 예측", "Pre-market AI forecast")}
        </h2>
        <span className="rounded-full bg-warn-soft px-3 py-1 text-xs font-bold text-warn">{t("실험 기능 · 투자 조언 아님", "Experimental · Not investment advice")}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        {t(
          "AI(Gemini)가 장 시작 전에 최근 뉴스와 종가로 다음 거래일의 상승 가능성을 추정합니다. 저장된 예측은 고칠 수 없고, 종가가 나오면 채점합니다. 한국 매 거래일 07:20 · 미국 21:30(KST)에 예측합니다.",
          "Before each session the AI (Gemini) estimates the chance the next close is higher, from recent news and closes. Saved forecasts can't be edited and are scored after the close. Korea 07:20 · US 21:30 (KST) each trading day.",
        )}
      </p>

      <div className="mt-4">
        {state.status === "error" ? (
          <StateBox kind="error" title={t("예측을 불러오지 못했습니다", "Couldn't load forecasts")} onRetry={state.error.retryable ? reload : undefined}>
            {errorText(state.error, "잠시 후 다시 시도해 주세요.", "Please try again.")}
          </StateBox>
        ) : state.status !== "ok" ? (
          <div className="skeleton h-40 rounded-2xl" />
        ) : !list.length ? (
          <Pending title={mode === "demo" ? t("시연 모드에는 예측 기록이 없습니다", "No forecasts in demo mode") : t("최근 3주 동안 저장된 예측이 없습니다", "No forecasts in the last 3 weeks")}>
            {mode === "demo"
              ? t("실제 연동(live)에서 회원에게 장 전 예측과 채점 결과가 표시됩니다.", "With live data, members see pre-market forecasts and their results here.")
              : t("예측 작업이 실행되면 여기에 표시됩니다.", "Forecasts will appear here once the scheduled job runs.")}
          </Pending>
        ) : (
          <>
            <div className="grid gap-5 xl:grid-cols-2">
              <MarketGroup market="KR" latest={latest} />
              <MarketGroup market="US" latest={latest} />
            </div>
            {past.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="text-sm font-extrabold">{t("지난 예측", "Past forecasts")}</h3>
                <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
                  {past.slice(0, 12).map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="w-20 shrink-0 text-xs text-muted tabular-nums">{dayLabel(p.target_date, lang)}</span>
                      <span className="font-semibold">{p.instrument_name[lang]}</span>
                      <span className={`tabular-nums ${upTone(p)}`}>
                        {dirText(p.direction, lang)} {Math.round(p.prob_up)}%
                      </span>
                      <OutcomeChip o={predictionOutcome(p)} lang={lang} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-4 text-xs text-muted">
              {summary.scored
                ? t(
                    `장 시작 전에 저장된 예측 중 채점된 ${summary.scored}건 중 ${summary.hits}건 적중 (최근 3주)`,
                    `${summary.hits} of ${summary.scored} scored forecasts saved before the open were correct (last 3 weeks)`,
                  )
                : t("아직 채점된 예측이 없습니다.", "No scored forecasts yet.")}
              {summary.smallSample && t(" — 표본이 적어 성능을 판단할 수 없습니다.", " — too few to judge performance.")}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
