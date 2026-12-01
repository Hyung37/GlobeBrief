// 장 전 AI 예측 화면 규칙 (2026-12-01) — 화면(PredictionsPanel)과 테스트가 같은 규칙을 쓴다.
// 예측은 GitHub Actions 예약 작업이 장 시작 전에 저장하고(services/ai/app/predict.py), 종가가 나오면 채점한다.
// 저장소는 장 시작 전에 저장된(before_open) 예측만 준다 — 늦게 저장된 것은 사후에 끼워 맞춘 것처럼 보일 수 있어 보여 주지 않는다.
import type { Lang } from "./contracts/ai";
import type { PredictionView } from "./contracts/domain";

/** 예측하는 종목 (화면 순서) — 한국장 07:20, 미국장 21:30(KST)에 예측 */
export const PREDICTION_INSTRUMENTS = [
  { id: "inst-kospi", market: "KR" },
  { id: "inst-kosdaq", market: "KR" },
  { id: "inst-spy", market: "US" },
  { id: "inst-qqq", market: "US" },
] as const;

/** 이보다 적게 채점됐으면 "표본이 적어 성능 판단 불가" */
export const MIN_SAMPLE = 30;

export type PredictionOutcome = "awaiting" | "hit" | "miss" | "flat" | "closed";

/** 채점 전 / 적중 / 빗나감 / 보합(종가가 같음 — 집계 제외) / 휴장(채점 없음) */
export function predictionOutcome(p: Pick<PredictionView, "score_status" | "actual_direction" | "hit">): PredictionOutcome {
  if (p.score_status === "no_session") return "closed";
  if (p.score_status !== "scored") return "awaiting";
  if (p.actual_direction === "flat" || p.hit == null) return "flat";
  return p.hit ? "hit" : "miss";
}

/** 종목마다 대상 날짜가 가장 늦은 예측 */
export function latestByInstrument(list: PredictionView[]): Map<string, PredictionView> {
  const out = new Map<string, PredictionView>();
  for (const p of list) {
    const cur = out.get(p.instrument_id);
    if (!cur || p.target_date > cur.target_date) out.set(p.instrument_id, p);
  }
  return out;
}

/** 최신 예측(종목별) + 지난 예측(최근 날짜부터) */
export function splitPredictions(list: PredictionView[]): { latest: Map<string, PredictionView>; past: PredictionView[] } {
  const latest = latestByInstrument(list);
  const ids = new Set([...latest.values()].map((p) => p.id));
  const order = new Map<string, number>(PREDICTION_INSTRUMENTS.map((x, i) => [x.id, i]));
  const past = list
    .filter((p) => !ids.has(p.id))
    .sort((a, b) => b.target_date.localeCompare(a.target_date) || (order.get(a.instrument_id) ?? 9) - (order.get(b.instrument_id) ?? 9));
  return { latest, past };
}

/** 적중 집계: 적중·빗나감만 센다(보합·휴장·채점 전 제외) */
export function scoreSummary(list: PredictionView[]): { scored: number; hits: number; smallSample: boolean } {
  let scored = 0;
  let hits = 0;
  for (const p of list) {
    const o = predictionOutcome(p);
    if (o === "hit" || o === "miss") {
      scored++;
      if (o === "hit") hits++;
    }
  }
  return { scored, hits, smallSample: scored < MIN_SAMPLE };
}

/** "장 시작 1시간 36분 전 저장" */
export function leadText(createdAt: string, marketOpenAt: string, lang: Lang): string {
  const min = Math.max(0, Math.round((Date.parse(marketOpenAt) - Date.parse(createdAt)) / 60_000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (lang === "en") return `Saved ${h ? `${h}h` : ""}${h && m ? " " : ""}${m || !h ? `${m}m` : ""} before the open`;
  return `장 시작 ${h ? `${h}시간` : ""}${h && m ? " " : ""}${m || !h ? `${m}분` : ""} 전 저장`;
}
