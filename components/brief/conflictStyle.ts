// 분쟁·폭력 레이어 색 (지구본·범례가 같이 쓴다).
// 나라 = 사망자 규모 단계(노랑 → 진한 빨강), 점 = 폭력 종류. 점은 나라 색(노랑~빨강) 위에서도 보이도록 흰색·보라·하늘색으로.
import type { DeathTier, ViolenceType } from "@/lib/layers/conflicts";

type Tier = Exclude<DeathTier, 0>;

export const TIER_STYLE: Record<Tier, { fill: string; hover: string; stroke: string; swatch: string }> = {
  1: { fill: "rgba(250, 204, 21, 0.26)", hover: "rgba(250, 204, 21, 0.42)", stroke: "rgba(253, 224, 71, 0.8)", swatch: "#facc15" },
  2: { fill: "rgba(249, 115, 22, 0.32)", hover: "rgba(249, 115, 22, 0.48)", stroke: "rgba(251, 146, 60, 0.85)", swatch: "#f97316" },
  3: { fill: "rgba(220, 38, 38, 0.38)", hover: "rgba(220, 38, 38, 0.54)", stroke: "rgba(248, 113, 113, 0.9)", swatch: "#dc2626" },
  4: { fill: "rgba(127, 29, 29, 0.62)", hover: "rgba(127, 29, 29, 0.78)", stroke: "rgba(254, 202, 202, 0.95)", swatch: "#7f1d1d" },
};

export const VIOLENCE_COLOR: Record<ViolenceType, string> = { state: "#f8fafc", nonstate: "#c084fc", onesided: "#22d3ee" };

export const VIOLENCE_LABEL: Record<ViolenceType, [string, string]> = {
  state: ["국가가 낀 무력 분쟁", "State-based armed conflict"],
  nonstate: ["무장 단체끼리 충돌", "Clashes between armed groups"],
  onesided: ["민간인 대상 폭력", "Violence against civilians"],
};

/** 단계 구간 글자 (GlobeBrief가 정한 구간) */
/** 단계 배지 글자색 (밝은 노랑·주황 바탕은 어두운 글자) */
export const TIER_TEXT: Record<Tier, string> = { 1: "#1c1917", 2: "#1c1917", 3: "#ffffff", 4: "#ffffff" };

export const TIER_LABEL: Record<Tier, [string, string]> = {
  1: ["25~99명", "25–99"],
  2: ["100~999명", "100–999"],
  3: ["1,000~9,999명", "1,000–9,999"],
  4: ["10,000명 이상", "10,000+"],
};
