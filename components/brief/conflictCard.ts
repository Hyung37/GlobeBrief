// 분쟁·폭력 나라 카드 — 지구본 말풍선(마우스를 올렸을 때)용 HTML.
// 누르면 고정되는 카드(GlobeLayers의 ConflictCountryCard)와 같은 모양·같은 자료(violenceBreakdown)를 쓴다.
import { violenceBreakdown, type CountryViolence, type DeathTier } from "@/lib/layers/conflicts";
import { localeOf, translator } from "@/lib/i18n";
import type { Lang } from "@/lib/contracts/ai";
import { TIER_LABEL, TIER_STYLE, TIER_TEXT, VIOLENCE_COLOR, VIOLENCE_LABEL } from "./conflictStyle";

export type RecentEvents = { count: number; deaths: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** 단계 배지·띠 색 (단계 0은 카드를 만들지 않는다) */
export const tierColors = (tier: DeathTier) => {
  const t = (tier || 1) as Exclude<DeathTier, 0>;
  return { swatch: TIER_STYLE[t].swatch, text: TIER_TEXT[t], ring: TIER_STYLE[t].stroke, label: TIER_LABEL[t] };
};

/** 최근 사건 줄. recent가 null이면(자료를 못 받음) 줄을 만들지 않는다 — 0건과 구분 */
export function recentText(recent: RecentEvents | null, lang: Lang): string | null {
  if (!recent) return null;
  const t = translator(lang);
  const loc = localeOf(lang);
  return recent.count > 0
    ? t(
        `최근 90일 사건 ${recent.count.toLocaleString(loc)}건 · 사망 약 ${recent.deaths.toLocaleString(loc)}명`,
        `Last 90 days: ${recent.count.toLocaleString(loc)} events · about ${recent.deaths.toLocaleString(loc)} deaths`,
      )
    : t("받은 최근 90일 자료에는 사건 없음", "No events in the last 90 days of data received");
}

const F = "Pretendard Variable,Pretendard,sans-serif";
const MUTED = "rgba(255,255,255,.62)";

/** 마우스를 올린 분쟁 나라 말풍선 */
export function conflictCardHtml(o: { name: string; v: CountryViolence; year: number; recent: RecentEvents | null; lang: Lang }): string {
  const { name, v, year, recent, lang } = o;
  const t = translator(lang);
  const loc = localeOf(lang);
  const c = tierColors(v.tier);
  const rows = violenceBreakdown(v);
  const bar = rows
    .map((r) => `<span style="display:block;height:100%;width:${(r.share * 100).toFixed(2)}%;background:${VIOLENCE_COLOR[r.type]}"></span>`)
    .join("");
  const lines = rows
    .map((r) => {
      const names = r.names.map(esc).join(" / ") + (r.more ? t(` 외 ${r.more}건`, ` +${r.more} more`) : "");
      return (
        `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:6px">` +
        `<span><span style="color:${VIOLENCE_COLOR[r.type]}">●</span> ${t(...VIOLENCE_LABEL[r.type])}</span>` +
        `<span style="font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap">${r.deaths.toLocaleString(loc)}${t("명", "")}</span></div>` +
        (names ? `<div style="padding-left:14px;color:${MUTED};font-size:11px;line-height:1.35">${names}</div>` : "")
      );
    })
    .join("");
  const rec = recentText(recent, lang);
  return (
    `<div data-conflict-card style="box-sizing:border-box;width:300px;max-width:calc(100vw - 32px);white-space:normal;background:rgba(2,6,23,.95);` +
    `border:1px solid rgba(255,255,255,.18);border-left:4px solid ${c.swatch};border-radius:12px;padding:10px 12px;color:#fff;` +
    `font:500 12px/1.45 ${F};box-shadow:0 10px 28px rgba(0,0,0,.5)">` +
    `<div style="font:700 14px/1.3 ${F}">${esc(name)}</div>` +
    `<div style="display:flex;align-items:center;gap:6px;margin-top:5px">` +
    `<span style="background:${c.swatch};color:${c.text};box-shadow:0 0 0 1px ${c.ring};border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700">${t(...c.label)}</span>` +
    `<span style="color:${MUTED};font-size:11px">${t(`${year}년 · UCDP`, `${year} · UCDP`)}</span></div>` +
    `<div style="margin-top:8px;font:800 20px/1.15 ${F};font-variant-numeric:tabular-nums">${t(`약 ${v.deaths.total.toLocaleString(loc)}명`, `~${v.deaths.total.toLocaleString(loc)}`)}</div>` +
    `<div style="color:${MUTED};font-size:11px">${t("조직적 폭력 사망 (UCDP 추정치)", "deaths in organized violence (UCDP estimate)")}</div>` +
    `<div style="display:flex;height:6px;margin-top:7px;border-radius:3px;overflow:hidden;background:rgba(255,255,255,.12)">${bar}</div>` +
    lines +
    (rec ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.14);color:rgba(255,255,255,.8);font-size:11px">${rec}</div>` : "") +
    `<div style="margin-top:4px;color:${MUTED};font-size:10.5px">${t("누르면 이 카드를 고정합니다", "Click to pin this card")}</div>` +
    `</div>`
  );
}
