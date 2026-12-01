import { describe, expect, it } from "vitest";
import type { PredictionView } from "@/lib/contracts/domain";
import { latestByInstrument, leadText, PREDICTION_INSTRUMENTS, predictionOutcome, scoreSummary, splitPredictions } from "@/lib/predictions";

// 장 전 AI 예측 화면 (2026-12-01): 회원에게 오늘 예측·지난 채점을 보여 준다.
// 저장소는 장 시작 전에 저장된(유효한) 예측만 준다 — 장이 시작된 뒤 늦게 저장된 것은 화면·집계에 없다.

const p = (o: Partial<PredictionView>): PredictionView => ({
  id: o.id ?? `${o.instrument_id ?? "inst-kospi"}-${o.target_date ?? "2026-11-28"}`,
  instrument_id: "inst-kospi",
  instrument_name: { ko: "코스피", en: "KOSPI" },
  market: "KR",
  target_date: "2026-11-28",
  prob_up: 44,
  direction: "down",
  rationale: { ko: "이유", en: "Reason" },
  created_at: "2026-11-27T22:24:00Z",
  market_open_at: "2026-11-28T00:00:00Z",
  score_status: "pending",
  actual_direction: null,
  hit: null,
  evidence: [],
  ...o,
});

describe("예측 결과 상태", () => {
  it("채점 전 / 적중 / 빗나감 / 보합(집계 제외) / 휴장", () => {
    expect(predictionOutcome(p({}))).toBe("awaiting");
    expect(predictionOutcome(p({ score_status: "scored", actual_direction: "down", hit: true }))).toBe("hit");
    expect(predictionOutcome(p({ score_status: "scored", actual_direction: "up", hit: false }))).toBe("miss");
    expect(predictionOutcome(p({ score_status: "scored", actual_direction: "flat", hit: null }))).toBe("flat");
    expect(predictionOutcome(p({ score_status: "no_session" }))).toBe("closed");
  });
});

describe("종목별 최신 예측과 지난 예측", () => {
  const list = [
    p({ target_date: "2026-11-27" }),
    p({ target_date: "2026-11-28" }),
    p({ instrument_id: "inst-spy", market: "US", target_date: "2026-11-27" }),
  ];

  it("종목마다 대상 날짜가 가장 늦은 예측 하나", () => {
    const latest = latestByInstrument(list);
    expect(latest.get("inst-kospi")?.target_date).toBe("2026-11-28");
    expect(latest.get("inst-spy")?.target_date).toBe("2026-11-27");
    expect(latest.has("inst-qqq")).toBe(false);
  });

  it("지난 예측 = 최신을 뺀 나머지, 최근 날짜부터", () => {
    const { latest, past } = splitPredictions([...list, p({ target_date: "2026-11-26" })]);
    expect(latest.size).toBe(2);
    expect(past.map((x) => x.target_date)).toEqual(["2026-11-27", "2026-11-26"]);
  });

  it("화면 순서: 한국(코스피·코스닥) → 미국(SPY·QQQ)", () => {
    expect(PREDICTION_INSTRUMENTS.map((x) => x.id)).toEqual(["inst-kospi", "inst-kosdaq", "inst-spy", "inst-qqq"]);
  });
});

describe("적중 집계 (채점된 것만, 보합·휴장·채점 전은 빼고)", () => {
  it("적중·빗나감만 센다", () => {
    const s = scoreSummary([
      p({ id: "a", score_status: "scored", actual_direction: "down", hit: true }),
      p({ id: "b", score_status: "scored", actual_direction: "up", hit: false }),
      p({ id: "c", score_status: "scored", actual_direction: "flat", hit: null }),
      p({ id: "d", score_status: "no_session" }),
      p({ id: "e" }),
    ]);
    expect(s).toEqual({ scored: 2, hits: 1, smallSample: true });
  });

  it("30건 미만이면 표본이 적다고 표시한다", () => {
    const many = Array.from({ length: 30 }, (_, i) => p({ id: String(i), score_status: "scored", actual_direction: "down", hit: true }));
    expect(scoreSummary(many).smallSample).toBe(false);
    expect(scoreSummary(many.slice(1)).smallSample).toBe(true);
  });
});

describe("장 시작 몇 분 전에 저장했나", () => {
  it("시간·분으로", () => {
    expect(leadText("2026-11-27T22:24:00Z", "2026-11-28T00:00:00Z", "ko")).toBe("장 시작 1시간 36분 전 저장");
    expect(leadText("2026-11-27T23:50:00Z", "2026-11-28T00:00:00Z", "ko")).toBe("장 시작 10분 전 저장");
    expect(leadText("2026-11-27T22:00:00Z", "2026-11-28T00:00:00Z", "en")).toBe("Saved 2h before the open");
  });
});
