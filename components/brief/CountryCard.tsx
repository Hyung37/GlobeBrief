"use client";
// 국가 카드: 국기·이름·관심 국가 버튼 + 탭(주요 뉴스·시장 정보·AI 분석·국가 정보)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/providers/AppProvider";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import { stockCountry, useAccount } from "@/lib/client/account";
import type { Quote } from "@/lib/quotes/types";
import { Flag } from "../shared/Flag";
import { MarketTile, Pending, StockRow, stockHref } from "./market";
import { NewsListState, useNews } from "./news";
import { SearchBox } from "./Search";
import { StarButton } from "./Star";

export type CountryTab = "news" | "market" | "ai" | "info";
const TABS: { id: CountryTab; label: [string, string] }[] = [
  { id: "news", label: ["주요 뉴스", "Top news"] },
  { id: "market", label: ["시장 정보", "Markets"] },
  { id: "ai", label: ["AI 분석", "AI analysis"] },
  { id: "info", label: ["국가 정보", "Country info"] },
];

/** 지금은 한국·미국만 시세를 보여준다 */
export const MARKET_COUNTRIES = ["KR", "US"] as const;
export const isMarketCountry = (code: string): code is "KR" | "US" => (MARKET_COUNTRIES as readonly string[]).includes(code);

/** 나라별 대표 시세 (오버뷰 응답의 id) */
export const COUNTRY_BENCHMARKS: Record<"KR" | "US", string[]> = {
  KR: ["KOSPI", "KOSDAQ", "FX:USDKRW"],
  US: ["US:SPY", "US:QQQ", "FX:USDKRW"],
};

interface Props {
  code: string;
  tab: CountryTab;
  onTab(t: CountryTab): void;
  onClose(): void;
  quotes: Map<string, Quote> | null;
}

export function CountryCard({ code, tab, onTab, onClose, quotes }: Props) {
  const { t, lang } = useApp();
  const c = COUNTRY_BY_CODE.get(code);
  const me = useAccount();
  const interested = me.hasCountry(code);
  /** 표시 언어의 이름, 그리고 그 아래 작게 보이는 다른 언어 이름 */
  const name = (lang === "en" ? c?.name_en : c?.name_ko) ?? code;
  const otherName = (lang === "en" ? c?.name_ko : c?.name_en) ?? "";

  return (
    <section aria-label={t(`${name} 정보`, `${name} info`)} className="flex h-full min-h-0 flex-col rounded-2xl bg-white p-4 text-ink shadow-panel sm:p-5">
      <div className="flex items-start gap-3">
        <Flag code={code} className="mt-0.5 h-9 w-[54px] shrink-0 rounded-md" label lang={lang} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-2xl font-extrabold tracking-tight">{name}</h2>
          <p className="truncate text-xs text-muted">
            <span lang={lang === "en" ? "ko" : "en"}>{otherName}</span> · {code}
          </p>
        </div>
        <StarButton kind="country" target={code} name={name} variant="pill" />
        <button onClick={onClose} aria-label={t("국가 카드 닫기", "Close country card")} className="-mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-soft hover:text-ink">
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div role="tablist" aria-label={t("국가 정보 탭", "Country info tabs")} className="mt-4 flex gap-1 border-b border-line">
        {TABS.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => onTab(x.id)}
            className={`-mb-px border-b-2 px-2.5 pb-2 text-sm font-semibold transition ${
              tab === x.id ? "border-accent text-accent" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t(...x.label)}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
        {tab === "market" ? (
          <MarketTab code={code} quotes={quotes} />
        ) : tab === "info" ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
            <dt className="text-muted">{t("한국어 이름", "Korean name")}</dt>
            <dd lang="ko" className="font-semibold">{c?.name_ko ?? code}</dd>
            <dt className="text-muted">{t("영어 이름", "English name")}</dt>
            <dd className="font-semibold">{c?.name_en ?? "–"}</dd>
            <dt className="text-muted">{t("국가 코드", "Country code")}</dt>
            <dd className="font-semibold">{code}</dd>
            <dt className="text-muted">{t("지도 중심", "Map center")}</dt>
            <dd className="font-semibold tabular-nums">{c ? `${c.centroid[0].toFixed(1)}°, ${c.centroid[1].toFixed(1)}°` : "–"}</dd>
            <dt className="text-muted">{t("시장 정보", "Market data")}</dt>
            <dd className="font-semibold">{isMarketCountry(code) ? t("제공 (일별 종가)", "Available (daily close)") : t("아직 제공하지 않음", "Not available yet")}</dd>
            <dt className="text-muted">{t("관심 국가", "Watchlist")}</dt>
            <dd className="font-semibold">
              {!me.signedIn ? t("로그인 후 등록 가능", "Log in to add") : interested ? t("등록됨", "Added") : t("등록 안 됨", "Not added")}
            </dd>
          </dl>
        ) : tab === "ai" ? (
          <Pending title={t("AI 분석 준비 중", "AI analysis coming soon")}>
            {t(
              `실제 뉴스와 AI 요약이 연결되면 ${name} 관련 분석이 여기에 표시됩니다.`,
              `Analysis about ${name} will appear here once live news and AI summaries are connected.`,
            )}
          </Pending>
        ) : (
          <NewsTab code={code} name={name} />
        )}
      </div>
    </section>
  );
}

function NewsTab({ code, name }: { code: string; name: string }) {
  const { t } = useApp();
  const news = useNews({ country: code, limit: 8 });
  return (
    <>
      <NewsListState items={news.items} error={news.error} onRetry={news.reload} empty={t(
          `실제 뉴스 수집이 연결되면 ${name}의 주요 뉴스가 출처와 함께 표시됩니다.`,
          `Top news about ${name} will appear here with sources once live news collection is connected.`,
        )} />
      <Link href={`/news?country=${code}`} className="mt-4 block w-full rounded-xl border border-line py-3 text-center text-sm font-semibold text-ink-2 hover:bg-soft">
        {t(`모든 ${name} 뉴스 보기`, `See all ${name} news`)}
      </Link>
    </>
  );
}

function MarketTab({ code, quotes }: { code: string; quotes: Map<string, Quote> | null }) {
  const { t } = useApp();
  const me = useAccount();
  const router = useRouter();
  if (!isMarketCountry(code))
    return (
      <Pending title={t("시장 정보는 한국·미국만 제공합니다", "Market data is available for Korea and the US only")}>
        {t(
          "다른 나라는 이후 단계에서 추가합니다. 관심 국가로 등록해 두면 지구본에 표시됩니다.",
          "Other countries will be added later. Add this country to your watchlist to see it on the globe.",
        )}
      </Pending>
    );
  const mine = me.stocks.filter((id) => stockCountry(id) === code);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2.5">
        {COUNTRY_BENCHMARKS[code].map((id) => (
          <MarketTile key={id} q={quotes?.get(id)} href={stockHref(id)} />
        ))}
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-extrabold">
            {t("관심 종목", "Watched stocks")} · {code === "KR" ? t("한국", "Korea") : t("미국", "US")}
          </h3>
          <span className="text-xs text-muted">{t(`${mine.length}개`, `${mine.length}`)}</span>
        </div>
        <SearchBox
          className="mt-2"
          stocks={code}
          placeholder={
            code === "KR"
              ? t("종목 검색 (예: 삼성전자, 005930)", "Search stocks (e.g. Samsung Electronics, 005930)")
              : t("종목 검색 (예: 애플, AAPL)", "Search stocks (e.g. Apple, AAPL)")
          }
          onPickStock={(s) => router.push(stockHref(s.id))}
        />
        {mine.length ? (
          <ul className="mt-1 divide-y divide-line">
            {mine.map((id) => (
              <StockRow key={id} id={id} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs leading-relaxed text-muted">
            {t(
              `종목을 검색하면 상세 정보를 볼 수 있고, ☆를 누르면 관심 종목으로 등록됩니다${me.signedIn ? "." : " (로그인 필요)."}`,
              `Search for a stock to see details, and tap ☆ to add it to your watchlist${me.signedIn ? "." : " (login required)."}`,
            )}
          </p>
        )}
        {code === "US" && <p className="mt-2 text-[11px] text-muted">
            {t(
              "미국 종목은 처음 볼 때 Alpha Vantage 호출 1회를 씁니다 (무료 하루 25회).",
              "Viewing a US stock for the first time uses one Alpha Vantage call (25 free per day).",
            )}
          </p>}
      </div>
    </div>
  );
}
