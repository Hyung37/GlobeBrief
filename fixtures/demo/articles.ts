import type {
  AnalysisBasis,
  AnalyzeRequest,
  AnalyzeResponse,
  CountryRole,
  EntityRole,
  Importance,
  Lang,
  MatchType,
  Relevance,
} from "@/lib/contracts/ai";
import type { AnalysisStatus, Category } from "@/lib/contracts/domain";
import { cpFind, cpLength } from "@/lib/pipeline/text";
import { ENTITIES, RELATIONS } from "./catalog";

/**
 * Synthetic demo articles (PRD §7: “가상 검증 시나리오”). None of these events happened.
 * Sources use the reserved example.com domain. Times are relative to “now” so the
 * 7-day backfill window is always exercised.
 */

type Ev = [field: "title" | "text", quote: string];
type M = [entity: string, type: MatchType, rel: Relevance, imp: Importance, ko: string, en: string, ev: string[], relations?: string[], uncertainty?: string];

interface Spec {
  id: string;
  lang: Lang;
  source: string;
  source_country: string | null;
  category: Category;
  hoursAgo: number;
  /** Hours between publication and first sighting; null = publisher gave no date. */
  publishedLagH: number | null;
  basis: AnalysisBasis;
  title: string;
  text: string | null;
  status?: AnalysisStatus;
  incoming?: boolean;
  analysis?: {
    evidence: Record<string, Ev>;
    summary: Record<Lang, { title: string; points: string[]; refs: string[] }>;
    translation: { lang: Lang; title: string; text: string | null };
    countries: [string, CountryRole, string[]][];
    entities: [string, EntityRole, string[]][];
    matches: M[];
    event: AnalyzeResponse["event"];
  };
}

export interface DemoArticle {
  id: string;
  url: string;
  source: string;
  source_country: string | null;
  original_language: Lang;
  category: Category;
  title: string;
  text: string | null;
  analysis_basis: AnalysisBasis;
  analysis_status: AnalysisStatus;
  hoursAgo: number;
  publishedLagH: number | null;
  incoming: boolean;
  request: AnalyzeRequest | null;
  response: AnalyzeResponse | null;
}

const SPECS: Spec[] = [
  {
    id: "demo-us-chip-controls",
    lang: "en",
    source: "Synthetic Policy Wire",
    source_country: "US",
    category: "technology",
    hoursAgo: 30,
    publishedLagH: 1,
    basis: "excerpt",
    title: "US expands export controls on advanced memory chips",
    text:
      "[SYNTHETIC] The US Commerce Department said on Tuesday it will expand export controls to cover high-bandwidth memory (HBM) chips produced abroad with US-origin equipment. Officials said the rule applies to fabrication plants in South Korea and Taiwan that serve customers in restricted markets. The controls take effect in 30 days.",
    analysis: {
      evidence: {
        e1: ["text", "expand export controls to cover high-bandwidth memory (HBM) chips produced abroad with US-origin equipment"],
        e2: ["text", "the rule applies to fabrication plants in South Korea and Taiwan"],
        e3: ["text", "The controls take effect in 30 days."],
        e4: ["text", "The US Commerce Department"],
      },
      summary: {
        ko: { title: "미국, 첨단 메모리 칩 수출 통제 확대", points: ["미국 상무부가 미국산 장비로 해외에서 생산한 HBM까지 수출 통제를 넓힌다고 밝힘", "한국·대만의 생산 시설이 적용 범위로 언급됨", "30일 후 시행"], refs: ["e1", "e2", "e3"] },
        en: { title: "US expands export controls on advanced memory chips", points: ["Commerce widens controls to HBM made abroad with US-origin tools", "Fabs in South Korea and Taiwan named in scope", "Takes effect in 30 days"], refs: ["e1", "e2", "e3"] },
      },
      translation: { lang: "ko", title: "미국, 첨단 메모리 칩 수출 통제 확대", text: "[가상] 미국 상무부는 화요일, 미국산 장비로 해외에서 생산된 고대역폭메모리(HBM) 칩까지 수출 통제를 확대한다고 밝혔다. 당국자들은 이 규정이 제한 시장의 고객에 공급하는 한국·대만의 반도체 생산 시설에 적용된다고 말했다. 통제는 30일 후 시행된다." },
      countries: [["US", "participant", ["e4"]], ["KR", "participant", ["e2"]], ["TW", "participant", ["e2"]]],
      entities: [["ind-semiconductor", "object", ["e1"]], ["country-US", "subject", ["e4"]], ["country-KR", "object", ["e2"]]],
      matches: [
        ["co-samsung-elec", "indirect", "high", "high", "기업명은 없지만 한국 내 HBM 생산 시설이 적용 대상이며, 삼성전자는 한국에서 HBM을 생산하는 메모리 기업(승인 관계 자료)", "Not named, but Korean HBM fabs are in scope and Samsung Electronics makes HBM in Korea (approved relation)", ["e1", "e2"], ["rel-samsung-semis"]],
        ["co-sk-hynix", "indirect", "high", "high", "한국 내 HBM 생산 시설이 적용 대상이며, SK하이닉스는 한국 HBM 생산 기업(승인 관계 자료)", "Korean HBM fabs are in scope; SK hynix produces HBM in Korea (approved relation)", ["e1", "e2"], ["rel-hynix-semis"]],
        ["ind-semiconductor", "direct", "high", "high", "반도체(HBM) 수출 통제가 기사의 주제", "The article is about chip (HBM) export controls", ["e1"]],
        ["country-US", "direct", "high", "high", "미국 상무부가 조치의 주체", "US Commerce is the acting party", ["e4"]],
        ["country-KR", "direct", "high", "normal", "한국 생산 시설이 적용 대상", "Korean fabs are explicitly in scope", ["e2"]],
        ["evt-us-chip-controls", "direct", "high", "high", "해당 사건 자체에 대한 보도", "Reports this event directly", ["e1"]],
        ["co-nvidia", "none", "low", "normal", "엔비디아와의 연결 근거가 기사에 없음", "No article evidence links NVIDIA", []],
      ],
      event: { type: "export_control", actors: ["country-US"], targets: ["country-KR", "ind-semiconductor"], occurred_at: "2026-10-13", new_facts: ["HBM made abroad with US tools is covered", "Effective in 30 days"] },
    },
  },
  {
    id: "demo-us-chip-controls-repeat-ko",
    lang: "ko",
    source: "가상경제신문",
    source_country: "KR",
    category: "technology",
    hoursAgo: 26,
    publishedLagH: 1,
    basis: "excerpt",
    title: "미국, 해외 생산 HBM까지 수출 통제…한국 공장도 대상",
    text: "[가상 기사] 미국 상무부가 미국산 장비로 해외에서 만든 HBM 칩도 수출 통제 대상에 포함한다고 발표했다. 한국 내 생산 시설도 적용 범위에 들어간다. 시행은 30일 뒤다.",
    analysis: {
      evidence: {
        e1: ["text", "미국산 장비로 해외에서 만든 HBM 칩도 수출 통제 대상에 포함"],
        e2: ["text", "한국 내 생산 시설도 적용 범위에 들어간다"],
        e3: ["text", "미국 상무부"],
      },
      summary: {
        ko: { title: "미국, 해외 생산 HBM 수출 통제 포함", points: ["미국산 장비로 해외에서 만든 HBM도 통제 대상", "한국 내 생산 시설 포함", "30일 뒤 시행"], refs: ["e1", "e2"] },
        en: { title: "US to cover foreign-made HBM in export controls", points: ["HBM made abroad with US tools is covered", "Facilities in Korea included", "Effective in 30 days"], refs: ["e1", "e2"] },
      },
      translation: { lang: "en", title: "US extends export controls to foreign-made HBM; Korean plants included", text: "[SYNTHETIC] The US Commerce Department announced that HBM chips made abroad with US-origin equipment will also be subject to export controls. Production facilities in Korea fall within scope. It takes effect in 30 days." },
      countries: [["US", "participant", ["e3"]], ["KR", "participant", ["e2"]]],
      entities: [["ind-semiconductor", "object", ["e1"]]],
      matches: [
        ["co-samsung-elec", "indirect", "high", "high", "한국 HBM 생산 시설이 적용 대상(승인 관계 자료)", "Korean HBM fabs in scope (approved relation)", ["e1", "e2"], ["rel-samsung-semis"]],
        ["co-sk-hynix", "indirect", "high", "high", "한국 HBM 생산 시설이 적용 대상(승인 관계 자료)", "Korean HBM fabs in scope (approved relation)", ["e1", "e2"], ["rel-hynix-semis"]],
        ["ind-semiconductor", "direct", "high", "high", "반도체 수출 통제 보도", "Chip export control report", ["e1"]],
        ["country-US", "direct", "high", "high", "미국 상무부가 조치 주체", "US Commerce acts", ["e3"]],
        ["country-KR", "direct", "high", "normal", "한국 시설이 적용 대상", "Korean facilities in scope", ["e2"]],
        ["evt-us-chip-controls", "direct", "high", "high", "같은 사건의 반복 보도", "Repeat coverage of the event", ["e1"]],
      ],
      event: { type: "export_control", actors: ["country-US"], targets: ["country-KR", "ind-semiconductor"], occurred_at: "2026-10-13", new_facts: ["HBM made abroad with US tools is covered", "Effective in 30 days"] },
    },
  },
  {
    id: "demo-kr-us-support",
    lang: "ko",
    source: "가상정책뉴스",
    source_country: "KR",
    category: "politics",
    hoursAgo: 50,
    publishedLagH: 2,
    basis: "excerpt",
    title: "정부, 미국 진출 기업 지원 위한 30억 달러 금융 패키지 발표",
    text:
      "[가상 기사] 한국 정부는 미국 내 투자 기업을 지원하기 위해 30억 달러 규모의 정책 금융 패키지를 마련한다고 발표했다. 지원 대상에는 조지아주 전기차 공장과 텍사스주 반도체 시설이 포함된다. 정부는 이란 정세에 따른 에너지 가격 변동도 위험 요인으로 언급했다.",
    analysis: {
      evidence: {
        e1: ["text", "한국 정부는 미국 내 투자 기업을 지원하기 위해 30억 달러 규모의 정책 금융 패키지를 마련"],
        e2: ["text", "조지아주 전기차 공장"],
        e3: ["text", "이란 정세에 따른 에너지 가격 변동"],
        e4: ["text", "텍사스주 반도체 시설"],
      },
      summary: {
        ko: { title: "한국 정부, 미국 투자 기업 대상 30억 달러 금융 지원", points: ["한국 정부가 미국 내 투자 기업 지원용 30억 달러 정책 금융 발표", "조지아주 전기차 공장·텍사스주 반도체 시설이 지원 대상", "이란 정세는 위험 요인으로만 언급"], refs: ["e1", "e2", "e3"] },
        en: { title: "Korea announces $30억 package for firms investing in the US", points: ["Korea's government sets up 30억-dollar policy financing for firms investing in the US", "Covers a Georgia EV plant and Texas chip facilities", "Iran mentioned only as an energy-price risk"], refs: ["e1", "e2", "e3"] },
      },
      translation: { lang: "en", title: "Government unveils 30억-dollar financing package for companies expanding into the US", text: "[SYNTHETIC] The Korean government announced a policy financing package worth 30억 dollars to support companies investing in the United States. Eligible projects include an EV plant in Georgia and semiconductor facilities in Texas. The government also cited energy price swings tied to the situation in Iran as a risk." },
      countries: [["KR", "participant", ["e1"]], ["US", "participant", ["e1"]], ["IR", "background", ["e3"]]],
      entities: [["country-KR", "subject", ["e1"]], ["country-US", "object", ["e1"]], ["evt-kr-us-trade", "subject", ["e1"]]],
      matches: [
        ["country-US", "direct", "high", "high", "미국 내 투자가 지원 대상(미국은 지원의 대상 국가)", "Investment in the US is the object of support", ["e1"]],
        ["country-KR", "direct", "high", "high", "한국 정부가 지원 주체", "Korean government is the actor", ["e1"]],
        ["evt-kr-us-trade", "direct", "high", "normal", "한미 투자 협력 사건에 해당", "Part of Korea–US investment cooperation", ["e1"]],
        ["co-hyundai-motor", "indirect", "medium", "normal", "기업명은 없으나 조지아주 전기차 공장이 지원 대상이며 현대자동차가 해당 지역 공장을 운영(승인 관계 자료). 실제 수혜 여부는 기사에 없음", "Not named; a Georgia EV plant is covered and Hyundai operates one there (approved relation). Actual eligibility not stated", ["e2"], ["rel-hyundai-us-plant"], "기사에 특정 기업명이 없어 관련 가능성으로만 표시"],
        ["co-samsung-elec", "insufficient", "low", "normal", "텍사스 반도체 시설 언급은 있으나 삼성전자와의 승인된 관계 자료가 없음", "Texas chip facilities mentioned, but no approved relation links Samsung Electronics", ["e4"], [], "관계 자료 부족"],
      ],
      event: { type: "investment_support", actors: ["country-KR"], targets: ["country-US"], occurred_at: "2026-10-12", new_facts: ["Policy financing package for US investment"] },
    },
  },
  {
    id: "demo-jp-toyota-battery",
    lang: "en",
    source: "Synthetic Asia Business",
    source_country: "SG",
    category: "economy",
    hoursAgo: 20,
    publishedLagH: 3,
    basis: "excerpt",
    title: "Toyota Motor to expand solid-state battery pilot line in Aichi",
    text:
      "[SYNTHETIC] Toyota Motor said it will expand its solid-state battery pilot line in Aichi prefecture, Japan, adding capacity for 10,000 vehicles a year. The company did not disclose the investment amount.",
    analysis: {
      evidence: {
        e1: ["text", "Toyota Motor said it will expand its solid-state battery pilot line in Aichi prefecture, Japan"],
        e2: ["text", "adding capacity for 10,000 vehicles a year"],
        e3: ["text", "The company did not disclose the investment amount."],
      },
      summary: {
        ko: { title: "도요타, 아이치현 전고체 배터리 시험 라인 확대", points: ["도요타자동차가 일본 아이치현의 전고체 배터리 시험 생산 라인 확대", "연 10,000대 분량 생산 능력 추가", "투자액은 공개하지 않음"], refs: ["e1", "e2", "e3"] },
        en: { title: "Toyota expands solid-state battery pilot line in Aichi", points: ["Pilot line in Aichi, Japan to grow", "Adds capacity for 10,000 vehicles a year", "Investment amount undisclosed"], refs: ["e1", "e2", "e3"] },
      },
      translation: { lang: "ko", title: "도요타자동차, 아이치현 전고체 배터리 시험 라인 확대", text: "[가상] 도요타자동차는 일본 아이치현의 전고체 배터리 시험 생산 라인을 확대해 연간 10,000대 분량의 생산 능력을 추가한다고 밝혔다. 회사는 투자 금액을 공개하지 않았다." },
      countries: [["JP", "occurrence", ["e1"]]],
      entities: [["co-toyota", "subject", ["e1"]], ["ind-battery", "object", ["e1"]]],
      matches: [
        ["co-toyota", "direct", "high", "normal", "도요타자동차가 발표 주체", "Toyota Motor is the announcing company", ["e1"]],
        ["country-JP", "direct", "high", "normal", "일본 아이치현에서 발생", "Takes place in Aichi, Japan", ["e1"]],
        ["ind-battery", "direct", "medium", "normal", "전고체 배터리 생산 관련", "About solid-state battery production", ["e1"]],
        ["ind-auto", "indirect", "medium", "normal", "완성차 업체의 배터리 투자(승인 관계 자료)", "Battery investment by a carmaker (approved relation)", ["e2"], ["rel-toyota-auto"]],
      ],
      event: { type: "capacity_expansion", actors: ["co-toyota"], targets: ["ind-battery"], occurred_at: "2026-10-13", new_facts: ["Pilot line expansion in Aichi"] },
    },
  },
  {
    id: "demo-jp-boj",
    lang: "en",
    source: "Synthetic Markets Daily",
    source_country: "GB",
    category: "economy",
    hoursAgo: 72,
    publishedLagH: 1,
    basis: "excerpt",
    title: "Bank of Japan holds rates, flags weak yen",
    text: "[SYNTHETIC] The Bank of Japan kept its policy rate at 0.5% and said a weak yen could push import prices higher.",
    analysis: {
      evidence: { e1: ["text", "The Bank of Japan kept its policy rate at 0.5%"], e2: ["text", "a weak yen could push import prices higher"] },
      summary: {
        ko: { title: "일본은행, 금리 동결·엔화 약세 경고", points: ["정책금리 0.5% 유지", "엔화 약세가 수입 물가를 올릴 수 있다고 언급"], refs: ["e1", "e2"] },
        en: { title: "BOJ holds at 0.5%, warns on weak yen", points: ["Policy rate held at 0.5%", "Weak yen may lift import prices"], refs: ["e1", "e2"] },
      },
      translation: { lang: "ko", title: "일본은행, 금리 동결하고 엔화 약세 경고", text: "[가상] 일본은행은 정책금리를 0.5%로 유지하고, 엔화 약세가 수입 물가를 끌어올릴 수 있다고 밝혔다." },
      countries: [["JP", "occurrence", ["e1"]]],
      entities: [["country-JP", "subject", ["e1"]]],
      matches: [["country-JP", "direct", "high", "normal", "일본 중앙은행의 결정", "Decision by Japan's central bank", ["e1"]]],
      event: { type: "rate_decision", actors: ["country-JP"], targets: ["country-JP"], occurred_at: "2026-10-11", new_facts: ["Rate held at 0.5%"] },
    },
  },
  {
    id: "demo-kr-samsung-hbm",
    lang: "ko",
    source: "가상테크타임스",
    source_country: "KR",
    category: "technology",
    hoursAgo: 96,
    publishedLagH: 1,
    basis: "excerpt",
    title: "삼성전자, 차세대 HBM 양산 일정 공개",
    text: "[가상 기사] 삼성전자는 차세대 HBM 제품을 2027년 상반기에 양산할 계획이라고 밝혔다. 회사는 평택 공장의 생산 라인을 전환할 예정이다.",
    analysis: {
      evidence: { e1: ["text", "삼성전자는 차세대 HBM 제품을 2027년 상반기에 양산할 계획"], e2: ["text", "평택 공장의 생산 라인을 전환할 예정"] },
      summary: {
        ko: { title: "삼성전자, 차세대 HBM 2027년 상반기 양산 계획", points: ["삼성전자가 차세대 HBM을 2027년 상반기 양산 예정", "평택 공장 라인 전환 계획"], refs: ["e1", "e2"] },
        en: { title: "Samsung Electronics targets 2027 for next-gen HBM", points: ["Mass production planned for the first half of 2027", "Pyeongtaek line to be converted"], refs: ["e1", "e2"] },
      },
      translation: { lang: "en", title: "Samsung Electronics unveils next-gen HBM production timeline", text: "[SYNTHETIC] Samsung Electronics said it plans to mass-produce next-generation HBM products in the first half of 2027. The company will convert a production line at its Pyeongtaek plant." },
      countries: [["KR", "occurrence", ["e2"]]],
      entities: [["co-samsung-elec", "subject", ["e1"]], ["ind-semiconductor", "object", ["e1"]]],
      matches: [
        ["co-samsung-elec", "direct", "high", "high", "삼성전자가 발표 주체", "Samsung Electronics is the announcing company", ["e1"]],
        ["ind-semiconductor", "direct", "high", "normal", "HBM 양산 계획", "HBM production plan", ["e1"]],
        ["country-KR", "direct", "medium", "normal", "한국 평택 공장 관련", "Concerns the Pyeongtaek plant in Korea", ["e2"]],
      ],
      event: { type: "production_plan", actors: ["co-samsung-elec"], targets: ["ind-semiconductor"], occurred_at: "2026-10-10", new_facts: ["Next-gen HBM mass production H1 2027"] },
    },
  },
  {
    id: "demo-samsung-group",
    lang: "en",
    source: "Synthetic Corporate Review",
    source_country: "US",
    category: "economy",
    hoursAgo: 40,
    publishedLagH: 2,
    basis: "excerpt",
    title: "Samsung Group affiliates launch joint sustainability fund",
    text: "[SYNTHETIC] Several Samsung Group affiliates, led by Samsung C&T, said they will create a joint sustainability fund. The statement did not list which affiliates will contribute.",
    analysis: {
      evidence: { e1: ["text", "Several Samsung Group affiliates, led by Samsung C&T"], e2: ["text", "The statement did not list which affiliates will contribute."] },
      summary: {
        ko: { title: "삼성그룹 계열사들, 공동 지속가능성 기금 조성", points: ["삼성물산 주도로 삼성그룹 일부 계열사가 공동 기금 조성", "참여 계열사 목록은 공개되지 않음"], refs: ["e1", "e2"] },
        en: { title: "Samsung Group affiliates form sustainability fund", points: ["Led by Samsung C&T", "Contributing affiliates not listed"], refs: ["e1", "e2"] },
      },
      translation: { lang: "ko", title: "삼성그룹 계열사들, 공동 지속가능성 기금 출범", text: "[가상] 삼성물산을 중심으로 한 삼성그룹 일부 계열사들이 공동 지속가능성 기금을 만든다고 밝혔다. 어떤 계열사가 참여하는지는 밝히지 않았다." },
      countries: [["KR", "background", ["e1"]]],
      entities: [["co-samsung-group", "subject", ["e1"]]],
      matches: [
        ["co-samsung-elec", "insufficient", "low", "normal", "삼성그룹 계열사 기사이나 삼성전자 참여 근거가 없음 (그룹≠삼성전자)", "Group-level news; no evidence Samsung Electronics takes part (group ≠ Samsung Electronics)", ["e2"], [], "참여 계열사 미공개"],
      ],
      event: { type: "fund_launch", actors: ["co-samsung-group"], targets: [], occurred_at: null, new_facts: [] },
    },
  },
  {
    id: "demo-nvidia-hbm",
    lang: "en",
    source: "Synthetic Silicon Report",
    source_country: "US",
    category: "technology",
    hoursAgo: 12,
    publishedLagH: 1,
    basis: "excerpt",
    title: "NVIDIA says next accelerators will rely on Korean HBM suppliers",
    text: "[SYNTHETIC] NVIDIA said its next accelerator generation will use HBM sourced from Korean suppliers. It did not name the suppliers.",
    analysis: {
      evidence: { e1: ["text", "NVIDIA said its next accelerator generation will use HBM sourced from Korean suppliers"], e2: ["text", "It did not name the suppliers."] },
      summary: {
        ko: { title: "엔비디아, 차세대 가속기에 한국산 HBM 사용", points: ["엔비디아가 차세대 가속기에 한국 공급사의 HBM 사용 계획", "공급사 이름은 밝히지 않음"], refs: ["e1", "e2"] },
        en: { title: "NVIDIA to use Korean HBM in next accelerators", points: ["Next generation to use HBM from Korean suppliers", "Suppliers not named"], refs: ["e1", "e2"] },
      },
      translation: { lang: "ko", title: "엔비디아, 차세대 가속기에 한국 HBM 공급사 활용", text: "[가상] 엔비디아는 차세대 가속기에 한국 공급사로부터 조달한 HBM을 사용할 것이라고 밝혔다. 공급사 이름은 밝히지 않았다." },
      countries: [["US", "background", ["e1"]], ["KR", "participant", ["e1"]]],
      entities: [["co-nvidia", "subject", ["e1"]], ["ind-semiconductor", "object", ["e1"]]],
      matches: [
        ["co-nvidia", "direct", "high", "high", "엔비디아의 발표", "NVIDIA's own announcement", ["e1"]],
        ["co-sk-hynix", "indirect", "high", "normal", "한국 HBM 공급사 언급 + SK하이닉스→엔비디아 HBM 공급 관계(승인 관계 자료)", "Korean HBM suppliers + approved SK hynix→NVIDIA HBM supply relation", ["e1"], ["rel-hynix-nvidia"]],
        ["co-samsung-elec", "indirect", "medium", "normal", "한국 HBM 생산 기업이지만 공급사 미특정", "Korean HBM maker, but supplier not specified", ["e1", "e2"], ["rel-samsung-semis"], "공급사 미공개"],
        ["ind-semiconductor", "direct", "high", "normal", "HBM 조달", "HBM sourcing", ["e1"]],
      ],
      event: { type: "sourcing_plan", actors: ["co-nvidia"], targets: ["ind-semiconductor", "country-KR"], occurred_at: "2026-10-14", new_facts: ["Next accelerators use Korean HBM"] },
    },
  },
  {
    id: "demo-us-cpi",
    lang: "en",
    source: "Synthetic Markets Daily",
    source_country: "GB",
    category: "economy",
    hoursAgo: 60,
    publishedLagH: 1,
    basis: "excerpt",
    title: "US consumer prices rise 0.3% in September",
    text: "[SYNTHETIC] US consumer prices rose 0.3% in September from August, in line with forecasts.",
    analysis: {
      evidence: { e1: ["text", "US consumer prices rose 0.3% in September from August"] },
      summary: {
        ko: { title: "미국 9월 소비자물가 0.3% 상승", points: ["전월 대비 0.3% 상승, 예상과 일치"], refs: ["e1"] },
        en: { title: "US CPI up 0.3% in September", points: ["Up 0.3% month on month, as forecast"], refs: ["e1"] },
      },
      translation: { lang: "ko", title: "미국 소비자물가, 전월 대비 0.3% 상승", text: "[가상] 미국 소비자물가가 지난달 전월 대비 0.3% 올라 예상과 일치했다." },
      countries: [["US", "occurrence", ["e1"]]],
      entities: [["country-US", "subject", ["e1"]]],
      matches: [["country-US", "direct", "high", "normal", "미국 물가 지표", "US price data", ["e1"]]],
      event: { type: "economic_data", actors: ["country-US"], targets: ["country-US"], occurred_at: "2026-10-12", new_facts: ["CPI +0.3% m/m"] },
    },
  },
  {
    id: "demo-kr-chip-exports",
    lang: "ko",
    source: "가상경제신문",
    source_country: "KR",
    category: "economy",
    hoursAgo: 110,
    publishedLagH: 1,
    basis: "excerpt",
    title: "9월 반도체 수출 20% 증가",
    text: "[가상 기사] 9월 한국의 반도체 수출이 전년 같은 달보다 20% 늘었다. 메모리 가격 상승이 영향을 줬다.",
    analysis: {
      evidence: { e1: ["text", "9월 한국의 반도체 수출이 전년 같은 달보다 20% 늘었다"], e2: ["text", "메모리 가격 상승이 영향을 줬다"] },
      summary: {
        ko: { title: "한국 9월 반도체 수출 20% 증가", points: ["전년 동월 대비 20% 증가", "메모리 가격 상승 영향"], refs: ["e1", "e2"] },
        en: { title: "Korea's September chip exports up 20%", points: ["Up 20% year on year", "Driven by higher memory prices"], refs: ["e1", "e2"] },
      },
      translation: { lang: "en", title: "September chip exports up 20%", text: "[SYNTHETIC] Korea's semiconductor exports in September rose 20% from the same month a year earlier, helped by higher memory prices." },
      countries: [["KR", "occurrence", ["e1"]]],
      entities: [["ind-semiconductor", "subject", ["e1"]], ["country-KR", "subject", ["e1"]]],
      matches: [
        ["ind-semiconductor", "direct", "high", "normal", "반도체 수출 통계", "Chip export data", ["e1"]],
        ["country-KR", "direct", "high", "normal", "한국 수출 통계", "Korean export data", ["e1"]],
      ],
      event: { type: "economic_data", actors: ["country-KR"], targets: ["ind-semiconductor"], occurred_at: "2026-10-09", new_facts: ["Chip exports +20% y/y"] },
    },
  },
  {
    id: "demo-oil-iran",
    lang: "en",
    source: "Synthetic Energy Brief",
    source_country: "AE",
    category: "economy",
    hoursAgo: 8,
    publishedLagH: 1,
    basis: "excerpt",
    title: "Oil climbs on Iran tensions; Japanese refiners cautious",
    text: "[SYNTHETIC] Oil prices rose as tensions involving Iran weighed on supply expectations. Japanese refiners said they would keep run rates unchanged.",
    analysis: {
      evidence: { e1: ["text", "tensions involving Iran weighed on supply expectations"], e2: ["text", "Japanese refiners said they would keep run rates unchanged"] },
      summary: {
        ko: { title: "이란 긴장에 유가 상승, 일본 정유사 신중", points: ["이란 관련 긴장이 공급 전망에 부담", "일본 정유사들은 가동률 유지"], refs: ["e1", "e2"] },
        en: { title: "Oil up on Iran tensions", points: ["Iran tensions weigh on supply outlook", "Japanese refiners hold run rates"], refs: ["e1", "e2"] },
      },
      translation: { lang: "ko", title: "이란 긴장에 유가 상승…일본 정유사들 신중", text: "[가상] 이란 관련 긴장이 공급 전망에 부담을 주면서 유가가 올랐다. 일본 정유사들은 가동률을 유지하겠다고 밝혔다." },
      countries: [["IR", "occurrence", ["e1"]], ["JP", "participant", ["e2"]]],
      entities: [["country-JP", "participant", ["e2"]]],
      matches: [["country-JP", "direct", "medium", "normal", "일본 정유사의 대응이 언급됨", "Japanese refiners' response mentioned", ["e2"]]],
      event: { type: "commodity_move", actors: ["IR"], targets: ["oil"], occurred_at: "2026-10-14", new_facts: ["Oil up on Iran tensions"] },
    },
  },
  {
    id: "demo-hyundai-title-only",
    lang: "en",
    source: "Synthetic Headline Feed",
    source_country: "US",
    category: "economy",
    hoursAgo: 5,
    publishedLagH: null,
    basis: "title_only",
    title: "Hyundai Motor shares climb in Seoul trading",
    text: null,
    analysis: {
      evidence: { e1: ["title", "Hyundai Motor shares climb in Seoul trading"] },
      summary: {
        ko: { title: "현대자동차 주가 서울 시장에서 상승", points: ["제목만 확보: 현대자동차 주가가 서울 거래에서 상승"], refs: ["e1"] },
        en: { title: "Hyundai Motor shares climb in Seoul", points: ["Headline only: shares rose in Seoul trading"], refs: ["e1"] },
      },
      translation: { lang: "ko", title: "현대자동차 주가, 서울 거래에서 상승", text: null },
      countries: [["KR", "occurrence", ["e1"]]],
      entities: [["co-hyundai-motor", "subject", ["e1"]]],
      matches: [["co-hyundai-motor", "direct", "high", "normal", "제목에 현대자동차가 주체로 등장", "Hyundai Motor is the headline subject", ["e1"]]],
      event: null,
    },
  },
  {
    id: "demo-pending",
    lang: "en",
    source: "Synthetic Policy Wire",
    source_country: "US",
    category: "politics",
    hoursAgo: 1,
    publishedLagH: 0,
    basis: "excerpt",
    title: "US and Japan officials meet on supply-chain security",
    text: "[SYNTHETIC] Officials from the United States and Japan met in Tokyo to discuss supply-chain security.",
    status: "pending",
  },
  {
    id: "demo-failed",
    lang: "ko",
    source: "가상정책뉴스",
    source_country: "KR",
    category: "politics",
    hoursAgo: 3,
    publishedLagH: 1,
    basis: "excerpt",
    title: "국회, 첨단산업 지원법 개정안 상정",
    text: "[가상 기사] 국회가 첨단산업 지원법 개정안을 상임위원회에 상정했다.",
    status: "failed",
  },

  // ---- “새 기사 수집” simulation (demo only) ----
  {
    id: "demo-in-chip-followup",
    incoming: true,
    lang: "en",
    source: "Synthetic Policy Wire",
    source_country: "US",
    category: "technology",
    hoursAgo: 0,
    publishedLagH: 0.5,
    basis: "excerpt",
    title: "US grants 12-month exemption for existing fabs under new chip controls",
    text: "[SYNTHETIC] The US Commerce Department said existing fabrication plants in South Korea will receive a 12-month exemption from the expanded HBM export controls.",
    analysis: {
      evidence: { e1: ["text", "existing fabrication plants in South Korea will receive a 12-month exemption"], e2: ["text", "expanded HBM export controls"], e3: ["text", "The US Commerce Department"] },
      summary: {
        ko: { title: "미국, 기존 한국 공장에 12개월 유예", points: ["확대된 HBM 수출 통제에서 한국 내 기존 공장에 12개월 유예 부여"], refs: ["e1", "e2"] },
        en: { title: "US gives existing Korean fabs 12-month exemption", points: ["Existing fabs in South Korea get a 12-month exemption from the HBM controls"], refs: ["e1", "e2"] },
      },
      translation: { lang: "ko", title: "미국, 새 반도체 통제에서 기존 공장에 12개월 유예", text: "[가상] 미국 상무부는 확대된 HBM 수출 통제에서 한국 내 기존 반도체 공장에 12개월 유예를 부여한다고 밝혔다." },
      countries: [["US", "participant", ["e3"]], ["KR", "participant", ["e1"]]],
      entities: [["ind-semiconductor", "object", ["e2"]]],
      matches: [
        ["co-samsung-elec", "indirect", "high", "high", "한국 내 HBM 공장 유예 결정(승인 관계 자료)", "Exemption for Korean HBM fabs (approved relation)", ["e1", "e2"], ["rel-samsung-semis"]],
        ["co-sk-hynix", "indirect", "high", "high", "한국 내 HBM 공장 유예 결정(승인 관계 자료)", "Exemption for Korean HBM fabs (approved relation)", ["e1", "e2"], ["rel-hynix-semis"]],
        ["ind-semiconductor", "direct", "high", "high", "HBM 수출 통제 후속 조치", "Follow-up on HBM controls", ["e2"]],
        ["country-US", "direct", "high", "high", "미국 상무부 결정", "US Commerce decision", ["e3"]],
        ["evt-us-chip-controls", "direct", "high", "high", "같은 사건의 새 사실(유예)", "New fact (exemption) in the same event", ["e1"]],
      ],
      event: { type: "export_control", actors: ["country-US"], targets: ["country-KR", "ind-semiconductor"], occurred_at: "2026-10-14", new_facts: ["HBM made abroad with US tools is covered", "12-month exemption for existing fabs"] },
    },
  },
  {
    id: "demo-in-chip-repeat",
    incoming: true,
    lang: "en",
    source: "Synthetic Asia Business",
    source_country: "SG",
    category: "technology",
    hoursAgo: 0,
    publishedLagH: 0.5,
    basis: "excerpt",
    title: "Explainer: what the US HBM export controls cover",
    text: "[SYNTHETIC] The US rule covers HBM made abroad with US-origin equipment and takes effect in 30 days.",
    analysis: {
      evidence: { e1: ["text", "covers HBM made abroad with US-origin equipment"], e2: ["text", "The US rule"] },
      summary: {
        ko: { title: "해설: 미국 HBM 수출 통제 범위", points: ["미국산 장비로 해외에서 만든 HBM이 대상, 30일 후 시행"], refs: ["e1"] },
        en: { title: "Explainer: scope of US HBM controls", points: ["Covers foreign-made HBM using US tools; effective in 30 days"], refs: ["e1"] },
      },
      translation: { lang: "ko", title: "해설: 미국 HBM 수출 통제는 무엇을 다루나", text: "[가상] 미국 규정은 미국산 장비로 해외에서 생산된 HBM을 대상으로 하며 30일 후 시행된다." },
      countries: [["US", "participant", ["e2"]]],
      entities: [["ind-semiconductor", "object", ["e1"]]],
      matches: [
        ["co-samsung-elec", "indirect", "high", "high", "HBM 통제 반복 보도(승인 관계 자료)", "Repeat coverage of HBM controls (approved relation)", ["e1"], ["rel-samsung-semis"]],
        ["ind-semiconductor", "direct", "high", "high", "HBM 통제 해설", "Explainer on HBM controls", ["e1"]],
        ["country-US", "direct", "high", "normal", "미국 규정", "US rule", ["e2"]],
        ["evt-us-chip-controls", "direct", "high", "high", "같은 사건 반복 보도", "Repeat coverage", ["e1"]],
      ],
      event: { type: "export_control", actors: ["country-US"], targets: ["country-KR", "ind-semiconductor"], occurred_at: "2026-10-13", new_facts: ["HBM made abroad with US tools is covered", "Effective in 30 days"] },
    },
  },
  {
    id: "demo-in-hyundai-georgia",
    incoming: true,
    lang: "ko",
    source: "가상산업일보",
    source_country: "KR",
    category: "economy",
    hoursAgo: 0,
    publishedLagH: 0.5,
    basis: "excerpt",
    title: "현대자동차, 미국 조지아 전기차 공장 2라인 가동",
    text: "[가상 기사] 현대자동차가 미국 조지아주 전기차 공장의 두 번째 생산 라인 가동을 시작했다.",
    analysis: {
      evidence: { e1: ["text", "현대자동차가 미국 조지아주 전기차 공장의 두 번째 생산 라인 가동을 시작"] },
      summary: {
        ko: { title: "현대차, 조지아 전기차 공장 2라인 가동", points: ["현대자동차가 미국 조지아주 공장 두 번째 라인 가동"], refs: ["e1"] },
        en: { title: "Hyundai starts second line at Georgia EV plant", points: ["Hyundai Motor begins second line at its Georgia EV plant"], refs: ["e1"] },
      },
      translation: { lang: "en", title: "Hyundai Motor starts second line at US Georgia EV plant", text: "[SYNTHETIC] Hyundai Motor began operating the second production line at its EV plant in Georgia, United States." },
      countries: [["US", "occurrence", ["e1"]], ["KR", "participant", ["e1"]]],
      entities: [["co-hyundai-motor", "subject", ["e1"]], ["ind-auto", "object", ["e1"]]],
      matches: [
        ["co-hyundai-motor", "direct", "high", "high", "현대자동차가 주체", "Hyundai Motor is the actor", ["e1"]],
        ["country-US", "direct", "high", "normal", "미국 조지아주에서 발생", "Takes place in Georgia, US", ["e1"]],
        ["ind-auto", "direct", "medium", "normal", "전기차 생산", "EV production", ["e1"]],
      ],
      event: { type: "capacity_expansion", actors: ["co-hyundai-motor"], targets: ["country-US"], occurred_at: "2026-10-14", new_facts: ["Second line started"] },
    },
  },
  {
    id: "demo-in-jp-us-minerals",
    incoming: true,
    lang: "en",
    source: "Synthetic Headline Feed",
    source_country: "US",
    category: "politics",
    hoursAgo: 0,
    publishedLagH: null,
    basis: "excerpt",
    title: "Japan and US agree on critical minerals framework",
    text: "[SYNTHETIC] Japan and the United States agreed on a framework for critical minerals cooperation.",
    analysis: {
      evidence: { e1: ["text", "Japan and the United States agreed on a framework for critical minerals cooperation"] },
      summary: {
        ko: { title: "일본·미국, 핵심 광물 협력 틀 합의", points: ["일본과 미국이 핵심 광물 협력 틀에 합의"], refs: ["e1"] },
        en: { title: "Japan, US agree critical minerals framework", points: ["Agreement on a critical minerals cooperation framework"], refs: ["e1"] },
      },
      translation: { lang: "ko", title: "일본과 미국, 핵심 광물 협력 틀 합의", text: "[가상] 일본과 미국이 핵심 광물 협력을 위한 틀에 합의했다." },
      countries: [["JP", "participant", ["e1"]], ["US", "participant", ["e1"]]],
      entities: [["country-JP", "subject", ["e1"]], ["country-US", "subject", ["e1"]]],
      matches: [
        ["country-JP", "direct", "high", "normal", "일본이 합의 당사국", "Japan is a party", ["e1"]],
        ["country-US", "direct", "high", "normal", "미국이 합의 당사국", "US is a party", ["e1"]],
      ],
      event: { type: "agreement", actors: ["country-JP", "country-US"], targets: ["minerals"], occurred_at: null, new_facts: ["Framework agreed"] },
    },
  },
];

const PROMPT_VERSION = "article-v1";

function build(spec: Spec): DemoArticle {
  const status: AnalysisStatus = spec.status ?? (spec.analysis ? "ready" : "pending");
  const entities = ENTITIES;
  const request: AnalyzeRequest = {
    request_id: `demo-${spec.id}`,
    article: {
      id: spec.id,
      language: spec.lang,
      title: spec.title,
      text: spec.text,
      analysis_basis: spec.basis,
      // Fixture dates are pinned so relation validity checks are deterministic.
      published_at: spec.publishedLagH == null ? null : "2026-10-14T00:00:00Z",
    },
    target_languages: ["ko", "en"],
    candidate_entities: entities.map((e) => ({ id: e.id, type: e.type, name: e.name.ko, aliases: [e.name.en, ...e.aliases], country_code: e.country_code })),
    approved_relations: RELATIONS.map((r) => ({
      id: r.id,
      from_entity_id: r.from_entity_id,
      to_entity_id: r.to_entity_id,
      relation_type: r.relation_type,
      scope: r.scope,
      evidence_text: r.evidence_text,
      valid_from: r.valid_from,
      valid_to: r.valid_to,
    })),
    prompt_version: PROMPT_VERSION,
  };

  let response: AnalyzeResponse | null = null;
  const a = spec.analysis;
  if (a) {
    const evidence = Object.entries(a.evidence).map(([id, [field, quote]]) => {
      const src = field === "title" ? spec.title : spec.text ?? "";
      const pos = cpFind(src, quote);
      if (!pos) throw new Error(`fixture ${spec.id}: quote not found: ${quote}`);
      return { id, field, ...pos, quote };
    });
    const other: Lang = spec.lang === "ko" ? "en" : "ko";
    response = {
      request_id: request.request_id,
      article_id: spec.id,
      analysis_basis: spec.basis,
      analyzed_range: spec.text
        ? { field: "text", start: 0, end: cpLength(spec.text), truncated: false }
        : { field: "title", start: 0, end: cpLength(spec.title), truncated: false },
      evidence,
      summaries: (["ko", "en"] as Lang[]).map((l) => ({
        language: l,
        title: a.summary[l].title,
        key_points: a.summary[l].points,
        evidence_refs: a.summary[l].refs,
      })),
      translations: [
        {
          language: other,
          title: a.translation.title,
          text: a.translation.text,
          scope: spec.basis === "title_only" ? "title" : spec.basis,
          omitted: a.translation.text == null,
        },
      ],
      countries: a.countries.map(([code, role, refs]) => ({ code, role, evidence_refs: refs })),
      entities: a.entities.map(([entity_id, role, refs]) => ({ entity_id, role, evidence_refs: refs })),
      matches: a.matches.map(([target_entity_id, type, relevance, importance, ko, en, refs, rels, unc]) => ({
        target_entity_id,
        type,
        relevance,
        importance,
        explanation: { ko, en },
        article_evidence_refs: refs,
        relation_ids: rels ?? [],
        uncertainty: unc ?? null,
      })),
      event: a.event,
      usage: { input_tokens: 0, output_tokens: 0, estimated: true },
      model: "demo-fixture",
      prompt_version: PROMPT_VERSION,
      validation: { status: "passed", issues: [] },
    };
  }

  return {
    id: spec.id,
    url: `https://example.com/globebrief-demo/${spec.id}`,
    source: spec.source,
    source_country: spec.source_country,
    original_language: spec.lang,
    category: spec.category,
    title: spec.title,
    text: spec.text,
    analysis_basis: spec.basis,
    analysis_status: status,
    hoursAgo: spec.hoursAgo,
    publishedLagH: spec.publishedLagH,
    incoming: spec.incoming ?? false,
    request,
    response,
  };
}

export const DEMO_ARTICLES: DemoArticle[] = SPECS.map(build);
export const DEMO_ARTICLE_BY_ID = new Map(DEMO_ARTICLES.map((a) => [a.id, a]));
