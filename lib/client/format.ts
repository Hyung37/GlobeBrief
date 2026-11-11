import type { Lang } from "../contracts/ai";

export function formatDateTime(iso: string | null | undefined, tz: string, lang: Lang): string {
  if (!iso) return lang === "ko" ? "알 수 없음" : "unknown";
  return new Intl.DateTimeFormat(lang === "ko" ? "ko-KR" : "en-US", {
    timeZone: tz,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function relativeTime(iso: string | null | undefined, lang: Lang, now = Date.now()): string {
  if (!iso) return lang === "ko" ? "시각 미상" : "time unknown";
  const diff = (Date.parse(iso) - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return lang === "ko" ? "방금" : "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export function formatPrice(v: number, currency: string, lang: Lang): string {
  return new Intl.NumberFormat(lang === "ko" ? "ko-KR" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "USD" ? 2 : 0,
  }).format(v);
}

export const LANG_LABEL: Record<Lang, string> = { ko: "한국어", en: "English" };

/** Market data providers by their stored id (docs/DATA_SOURCES.md). Unknown ids are shown as-is. */
const PROVIDER_LABEL: Record<string, string> = {
  krx: "KRX Open API",
  alphavantage: "Alpha Vantage",
  "demo-synthetic": "시연용 가상 값",
};
export function providerLabel(id: string): string {
  return PROVIDER_LABEL[id] ?? id;
}
