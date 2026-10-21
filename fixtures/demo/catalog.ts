import type { ApprovedRelation } from "@/lib/contracts/ai";
import type { Entity } from "@/lib/contracts/domain";

/**
 * Demo/test catalog (TRD §5.3). Every relation here is synthetic=true and must never be
 * loaded into live alerting. Entity names are real organisations; the relations and
 * all article content in fixtures/demo are invented for demonstration.
 */

export const NEWS_COUNTRIES = ["KR", "US", "JP"] as const;

export const ENTITIES: Entity[] = [
  { id: "country-KR", type: "country", name: { ko: "대한민국", en: "South Korea" }, country_code: "KR", aliases: ["한국", "Korea", "Republic of Korea", "Seoul"], followable: true },
  { id: "country-US", type: "country", name: { ko: "미국", en: "United States" }, country_code: "US", aliases: ["US", "U.S.", "USA", "Washington"], followable: true },
  { id: "country-JP", type: "country", name: { ko: "일본", en: "Japan" }, country_code: "JP", aliases: ["Tokyo"], followable: true },

  { id: "co-samsung-elec", type: "company", name: { ko: "삼성전자", en: "Samsung Electronics" }, country_code: "KR", aliases: ["Samsung Electronics Co."], followable: true },
  { id: "co-sk-hynix", type: "company", name: { ko: "SK하이닉스", en: "SK hynix" }, country_code: "KR", aliases: ["SK Hynix", "하이닉스"], followable: true },
  { id: "co-hyundai-motor", type: "company", name: { ko: "현대자동차", en: "Hyundai Motor" }, country_code: "KR", aliases: ["현대차", "Hyundai Motor Company"], followable: true },
  { id: "co-toyota", type: "company", name: { ko: "도요타자동차", en: "Toyota Motor" }, country_code: "JP", aliases: ["토요타", "Toyota"], followable: true },
  { id: "co-nvidia", type: "company", name: { ko: "엔비디아", en: "NVIDIA" }, country_code: "US", aliases: ["Nvidia"], followable: true },
  // Disambiguation only: a group is not its electronics affiliate (PRD §6.1-2).
  { id: "co-samsung-group", type: "company", name: { ko: "삼성그룹", en: "Samsung Group" }, country_code: "KR", aliases: [], followable: false },

  { id: "ind-semiconductor", type: "industry", name: { ko: "반도체", en: "Semiconductors" }, country_code: null, aliases: ["chip", "chips", "memory", "HBM"], followable: true },
  { id: "ind-auto", type: "industry", name: { ko: "자동차", en: "Automotive" }, country_code: null, aliases: ["EV", "전기차", "carmaker"], followable: true },
  { id: "ind-battery", type: "industry", name: { ko: "2차전지", en: "Batteries" }, country_code: null, aliases: ["배터리", "battery", "solid-state battery"], followable: true },

  { id: "evt-us-chip-controls", type: "event", name: { ko: "미국 반도체 수출 통제 (가상)", en: "US chip export controls (synthetic)" }, country_code: "US", aliases: [], followable: true },
  { id: "evt-kr-us-trade", type: "event", name: { ko: "한미 통상·투자 협력 (가상)", en: "Korea–US trade & investment (synthetic)" }, country_code: null, aliases: [], followable: true },
];

export const ENTITY_BY_ID = new Map(ENTITIES.map((e) => [e.id, e]));

export interface DemoRelation extends ApprovedRelation {
  evidence_url: string | null;
  verified_at: string;
  synthetic: true;
}

const rel = (r: Omit<DemoRelation, "synthetic" | "verified_at" | "evidence_url">): DemoRelation => ({
  ...r,
  evidence_url: null,
  verified_at: "2026-10-01",
  synthetic: true,
});

export const RELATIONS: DemoRelation[] = [
  rel({ id: "rel-samsung-semis", from_entity_id: "co-samsung-elec", to_entity_id: "ind-semiconductor", relation_type: "member_of_industry", scope: { segments: ["memory", "HBM", "foundry"], region: "KR" }, evidence_text: "[가상] 삼성전자는 메모리·파운드리 사업을 운영한다.", valid_from: "2020-01-01", valid_to: null }),
  rel({ id: "rel-hynix-semis", from_entity_id: "co-sk-hynix", to_entity_id: "ind-semiconductor", relation_type: "member_of_industry", scope: { segments: ["memory", "HBM"], region: "KR" }, evidence_text: "[가상] SK하이닉스는 메모리 반도체 기업이다.", valid_from: "2020-01-01", valid_to: null }),
  rel({ id: "rel-hynix-nvidia", from_entity_id: "co-sk-hynix", to_entity_id: "co-nvidia", relation_type: "supplies_to", scope: { product: "HBM" }, evidence_text: "[가상] SK하이닉스는 엔비디아에 HBM을 공급한다.", valid_from: "2024-01-01", valid_to: null }),
  rel({ id: "rel-hyundai-us-plant", from_entity_id: "co-hyundai-motor", to_entity_id: "country-US", relation_type: "operates_facility", scope: { product: "EV", region: "Georgia" }, evidence_text: "[가상] 현대자동차는 미국 조지아주에서 전기차 공장을 운영한다.", valid_from: "2025-01-01", valid_to: null }),
  rel({ id: "rel-hyundai-auto", from_entity_id: "co-hyundai-motor", to_entity_id: "ind-auto", relation_type: "member_of_industry", scope: {}, evidence_text: "[가상] 현대자동차는 완성차 제조사다.", valid_from: "2020-01-01", valid_to: null }),
  rel({ id: "rel-toyota-auto", from_entity_id: "co-toyota", to_entity_id: "ind-auto", relation_type: "member_of_industry", scope: {}, evidence_text: "[가상] 도요타자동차는 완성차 제조사다.", valid_from: "2020-01-01", valid_to: null }),
  // Expired on purpose: validation must reject it for current articles.
  rel({ id: "rel-toyota-battery-jv-expired", from_entity_id: "co-toyota", to_entity_id: "ind-battery", relation_type: "joint_venture", scope: { product: "battery" }, evidence_text: "[가상] 종료된 합작 관계 (만료 테스트용).", valid_from: "2021-01-01", valid_to: "2025-06-30" }),
];

export const RELATION_BY_ID = new Map(RELATIONS.map((r) => [r.id, r]));
