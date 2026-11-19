import type { Lang } from "../contracts/ai";
import { localeOf } from "../i18n";

export function formatDateTime(iso: string | null | undefined, tz: string, lang: Lang): string {
  if (!iso) return lang === "ko" ? "알 수 없음" : "unknown";
  return new Intl.DateTimeFormat(localeOf(lang), {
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
  return new Intl.NumberFormat(localeOf(lang), {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "USD" ? 2 : 0,
  }).format(v);
}

/** 언어 이름을 그 언어 자체로 (언어 고르기 메뉴용) */
export const LANG_LABEL: Record<Lang, string> = { ko: "한국어", en: "English" };

/** 언어 이름을 표시 언어로 (영어 화면은 "Korean"). 한국어 화면은 기존 표기(LANG_LABEL)를 그대로 쓴다 */
const LANG_NAME: Record<Lang, Record<Lang, string>> = {
  ko: LANG_LABEL,
  en: { ko: "Korean", en: "English" },
};
export function langName(l: Lang, lang: Lang = "ko"): string {
  return LANG_NAME[lang][l];
}

/** Market data providers by their stored id (docs/DATA_SOURCES.md). Unknown ids are shown as-is. */
const PROVIDER_LABEL: Record<string, { ko: string; en: string }> = {
  krx: { ko: "KRX Open API", en: "KRX Open API" },
  alphavantage: { ko: "Alpha Vantage", en: "Alpha Vantage" },
  "demo-synthetic": { ko: "시연용 가상 값", en: "Synthetic demo values" },
};
export function providerLabel(id: string, lang: Lang = "ko"): string {
  return PROVIDER_LABEL[id]?.[lang] ?? id;
}
