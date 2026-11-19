"use client";
// 관심: 개인 맞춤화 (관심 국가 · 관심 종목). 로그인한 계정에 저장된다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MAX_COUNTRIES, MAX_STOCKS, stockCountry, useAccount } from "@/lib/client/account";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import { useApp } from "../providers/AppProvider";
import { Flag } from "../shared/Flag";
import { Pending, StockRow, stockHref } from "./market";
import { SearchBox } from "./Search";
import { StarButton } from "./Star";

export function InterestsPage() {
  const { t, lang } = useApp();
  const me = useAccount();
  const router = useRouter();

  if (me.status === "loading") return <div className="skeleton mx-auto h-96 max-w-5xl rounded-3xl" />;
  if (!me.user)
    return (
      <section className="mx-auto max-w-xl rounded-3xl bg-white p-6 text-center shadow-card">
        <h1 className="text-2xl font-extrabold">{t("관심 설정", "Watchlist")}</h1>
        <Pending className="mt-4" title={t("로그인이 필요합니다", "Please log in")}>
          {t(
            "관심 국가·관심 종목과 뉴스 알림 대상은 로그인한 뒤 설정할 수 있고, 계정에 저장됩니다.",
            "Log in to set up watched countries, stocks and news alert topics. They're saved to your account.",
          )}
        </Pending>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/login?next=%2Finterests" className="rounded-full px-5 py-2.5 text-sm font-bold ring-1 ring-line hover:bg-soft">
            {t("로그인", "Log in")}
          </Link>
          <Link href="/signup" className="rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white">
            {t("회원가입", "Sign up")}
          </Link>
        </div>
      </section>
    );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">{t("관심 설정", "Watchlist")}</h1>
        <p className="text-sm text-muted">
          {lang === "en" ? (
            <>
              Saved to the <b className="text-ink-2">{me.user.username}</b> account. Search only opens an item; tap ☆ to add it.
            </>
          ) : (
            <>
              <b className="text-ink-2">{me.user.username}</b> 계정에 저장됩니다. 검색은 이동만 하고, ☆를 눌러야 등록됩니다.
            </>
          )}
        </p>
      </div>

      <section className="rounded-3xl bg-white p-5 shadow-card">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-extrabold">{t("관심 국가", "Countries")}</h2>
          <span className="text-xs text-muted">
            {me.countries.length}/{MAX_COUNTRIES}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {t("지구본에 노란색과 이름표로 표시되고, 탐색 화면의 첫 국가가 됩니다.", "Shown in yellow with a label on the globe, and listed first on the Explore page.")}
        </p>
        <SearchBox className="mt-3 max-w-md" stocks={null} countries placeholder={t("국가 검색 (예: 일본, ㅇㅂ, Germany)", "Search countries (e.g. Japan, Germany, 일본)")} onPickCountry={(code) => router.push(`/?country=${code}`)} />
        {me.countries.length ? (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {me.countries.map((code) => {
              const c = COUNTRY_BY_CODE.get(code);
              const name = (lang === "en" ? c?.name_en : c?.name_ko) ?? code;
              return (
                <li key={code} className="flex items-center gap-2 rounded-xl border border-line p-2 pl-3">
                  <Flag code={code} className="h-6 w-9" />
                  <Link href={`/?country=${code}`} className="min-w-0 flex-1 rounded-lg px-1 py-1 hover:bg-soft">
                    <span className="block truncate text-sm font-bold">{name}</span>
                    <span className="block truncate text-xs text-muted">
                      <span lang={lang === "en" ? "ko" : "en"}>{lang === "en" ? c?.name_ko : c?.name_en}</span> ·{t("지구본에서 보기", "View on globe")}
                    </span>
                  </Link>
                  <StarButton kind="country" target={code} name={name} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted">
            {lang === "en" ? (
              <>
                None yet. Tap ☆ in search results, or “☆ Watchlist” on a country card on the{" "}
                <Link href="/" className="font-semibold text-accent">globe</Link>.
              </>
            ) : (
              <>
                아직 없습니다. 검색 결과의 ☆나 <Link href="/" className="font-semibold text-accent">지구본</Link> 국가 카드의 “☆ 관심 국가”를 누르세요.
              </>
            )}
          </p>
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-card">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-extrabold">{t("관심 종목", "Stocks")}</h2>
          <span className="text-xs text-muted">
            {me.stocks.length}/{MAX_STOCKS}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {t("한국(KOSPI·KOSDAQ)·미국 종목. 종목을 누르면 상세 화면으로 갑니다.", "Korean (KOSPI, KOSDAQ) and US stocks. Tap a stock to see its details.")}
        </p>
        <SearchBox
          className="mt-3 max-w-md"
          stocks="all"
          placeholder={t("종목 검색 (예: 삼성전자, ㅅㅅㅈㅈ, 애플, AAPL)", "Search stocks (e.g. Samsung Electronics, Apple, AAPL)")}
          onPickStock={(s) => router.push(stockHref(s.id))} />
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {(["KR", "US"] as const).map((c) => {
            const list = me.stocks.filter((id) => stockCountry(id) === c);
            return (
              <div key={c}>
                <h3 className="flex items-center gap-2 text-sm font-extrabold">
                  <Flag code={c} className="h-4 w-6" />
                  {c === "KR" ? t("한국", "Korea") : t("미국", "United States")} ({list.length})
                </h3>
                {list.length ? (
                  <ul className="mt-1 divide-y divide-line">
                    {list.map((id) => (
                      <StockRow key={id} id={id} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-muted">{t("없음", "None")}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
