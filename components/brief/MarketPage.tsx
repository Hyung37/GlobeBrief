"use client";
// 시장: 장 전 AI 예측(회원, 2026-12-01), 한국·미국 대표 지수, 원/달러 환율, 나라별 관심 종목
import Link from "next/link";
import { useRouter } from "next/navigation";
import { stockCountry, useAccount } from "@/lib/client/account";
import type { Quote } from "@/lib/quotes/types";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { Meta } from "../shared/ui";
import { useOverview } from "./HomeDashboard";
import { PredictionsPanel } from "./PredictionsPanel";
import { Change, fmtDate, fmtPrice, quoteErrorText, quoteHint, quoteLabel, quoteWarningText, Spark, staleSentence, StockRow, stockHref } from "./market";
import { SearchBox } from "./Search";

function BigTile({ q }: { q: Quote | undefined }) {
  const { t, lang } = useApp();
  if (!q) return <div className="skeleton h-48 rounded-2xl" />;
  const hint = quoteHint(q.error, lang);
  return (
    <Link href={stockHref(q.id)} className="block rounded-2xl bg-soft p-4 transition-colors hover:bg-accent-soft">
      <p className="text-sm font-semibold text-muted">{quoteLabel(q, lang)}</p>
      {q.error || !q.latest ? (
        <p className="mt-2 text-sm text-bad">
          {t("불러오지 못함", "Couldn't load")}
          <span className="block">{quoteErrorText(q.error, lang)}</span>
          {hint && <span className="block text-xs text-muted">{hint}</span>}
        </p>
      ) : (
        <>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight tabular-nums">{fmtPrice(q, q.latest.close, lang)}</span>
          </div>
          <Change pct={q.latest.changePct} abs={q.latest.change} q={q} className="text-sm" />
          <Spark values={q.history.map((b) => b.close)} className="mt-2 h-16 w-full" />
          <dl className="mt-2 grid grid-cols-4 gap-x-2 text-xs">
            <dt className="text-muted">{t("시가", "Open")}</dt>
            <dd className="tabular-nums">{fmtPrice(q, q.latest.open, lang)}</dd>
            <dt className="text-muted">{t("고가", "High")}</dt>
            <dd className="tabular-nums">{fmtPrice(q, q.latest.high, lang)}</dd>
            <dt className="text-muted">{t("저가", "Low")}</dt>
            <dd className="tabular-nums">{fmtPrice(q, q.latest.low, lang)}</dd>
            <dt className="text-muted">{t("기준일", "As of")}</dt>
            <dd>{fmtDate(q.latest.date).slice(5)}</dd>
          </dl>
          <Meta
            className="mt-2 text-[11px] text-muted"
            items={[
              t(`최근 ${q.history.length}거래일`, `Last ${q.history.length} trading days`),
              q.country === "US" && q.kind !== "fx" ? t("미국 거래일 종가", "US trading-day close") : t("일별 종가", "Daily close"),
            ]}
          />
          {q.warning && (
            <p className="mt-2 rounded-lg bg-warn-soft px-2.5 py-1.5 text-xs font-semibold leading-snug text-warn">
              {staleSentence(q, q.latest.date, lang)}
              {lang !== "en" && <span className="block font-normal">{quoteWarningText(q.warning, lang)}</span>}
            </p>
          )}
        </>
      )}
    </Link>
  );
}

export function MarketPage() {
  const { t } = useApp();
  const { quotes, avUsage, error } = useOverview();
  const me = useAccount();
  const router = useRouter();

  const section = (code: "KR" | "US", title: string, ids: string[]) => {
    const mine = me.stocks.filter((id) => stockCountry(id) === code);
    return (
      <section className="rounded-3xl bg-white p-5 shadow-card">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <Flag code={code} className="h-5 w-7" />
          {title}
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {ids.map((id) => (
            <BigTile key={id} q={quotes?.get(id)} />
          ))}
        </div>
        <h3 className="mt-6 text-sm font-extrabold">{t(`관심 종목 (${mine.length})`, `Watchlist (${mine.length})`)}</h3>
        <SearchBox
          className="mt-2"
          stocks={code}
          placeholder={
            code === "KR"
              ? t("종목 검색 (예: 삼성전자, ㅅㅅㅈㅈ, 삼전, 005930)", "Search stocks (e.g. Samsung Electronics, 005930)")
              : t("종목 검색 (예: 애플, AAPL, nvidia)", "Search stocks (e.g. Apple, AAPL, nvidia)")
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
          <p className="mt-3 text-xs text-muted">{me.signedIn
              ? t("검색 결과나 종목 상세 화면의 ☆를 눌러 관심 종목을 추가하세요.", "Tap ☆ in search results or on a stock page to add it to your watchlist.")
              : t("로그인하면 ☆로 관심 종목을 등록할 수 있습니다.", "Log in to add stocks to your watchlist with ☆.")}</p>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold">{t("시장", "Markets")}</h1>
          <Meta className="text-sm text-muted" items={[
              t("일별 종가 기준 (실시간 아님)", "Daily closes (not real-time)"),
              t("한국 KRX Open API", "Korea: KRX Open API"),
              t("미국·환율 Alpha Vantage", "US & FX: Alpha Vantage"),
            ]} />
        </div>
        {avUsage && (
          <p className="text-xs text-muted">
            {t(
              `Alpha Vantage 오늘 ${avUsage.count}/${avUsage.limit}회 사용 (이 앱이 센 값)`,
              `Alpha Vantage: ${avUsage.count}/${avUsage.limit} calls today (counted by this app)`,
            )}
          </p>
        )}
      </div>
      <PredictionsPanel />
      {error && <p className="rounded-xl bg-bad-soft p-3 text-sm text-bad">{t(`시세를 불러오지 못했습니다: ${error}`, "Couldn't load market data.")}</p>}
      <section className="rounded-3xl bg-white p-5 shadow-card">
        <h2 className="text-xl font-extrabold">{t("환율", "Exchange rate")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <BigTile q={quotes?.get("FX:USDKRW")} />
        </div>
      </section>
      <div className="grid gap-4 xl:grid-cols-2">
        {section("KR", t("한국", "Korea"), ["KOSPI", "KOSDAQ"])}
        {section("US", t("미국", "US"), ["US:SPY", "US:QQQ"])}
      </div>
    </div>
  );
}
