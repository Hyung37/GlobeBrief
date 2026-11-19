// 서버(lib/quotes/service.ts)와 화면이 같이 쓰는 시세 타입

/** PT = 지수 포인트(통화 없음) */
export type Currency = "KRW" | "USD" | "PT";

export interface QuoteDef {
  /** "KOSPI", "US:SPY", "FX:USDKRW", "KOSPI:005930", "US:AAPL" */
  id: string;
  kind: "index" | "stock" | "fx";
  country: "KR" | "US";
  market: string;
  code: string;
  label: string;
  /** 영어 화면용 이름 (대표 지수·환율만. 없으면 label) */
  label_en?: string;
  currency: Currency;
}

/** 표시 언어에 맞는 지수·환율 이름 */
export const quoteLabel = (q: Pick<QuoteDef, "label" | "label_en">, lang: "ko" | "en") => (lang === "en" ? (q.label_en ?? q.label) : q.label);

export interface QuoteBar {
  /** YYYYMMDD (한국: 한국 거래일, 미국: 미국 거래일) */
  date: string;
  close: number;
  change: number | null;
  changePct: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  /** 거래대금 (한국만) */
  value?: number | null;
}

export interface QuoteError {
  message: string;
  hint: string;
}

export interface Quote extends QuoteDef {
  name: string | null;
  /** 미국 종목의 한글 이름 (예: 애플) */
  alias: string | null;
  latest: (QuoteBar & { open: number | null; high: number | null; low: number | null; volume: number | null; marketCap?: number | null }) | null;
  history: QuoteBar[];
  error: QuoteError | null;
  /** 새로 받지 못해 저장된 데이터를 보여주는 경우 */
  warning: QuoteError | null;
}

export interface UniverseItem {
  id: string;
  country: "KR" | "US";
  market: string;
  exchange: string;
  code: string;
  name: string;
  aliases: string[];
  etf: boolean;
  close?: number;
  changePct?: number;
  marketCap?: number;
  weight?: number;
}
