"use client";
// 관심: 개인 맞춤화 (관심 국가 · 관심 종목). 로그인한 계정에 저장된다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MAX_COUNTRIES, MAX_STOCKS, stockCountry, useAccount } from "@/lib/client/account";
import { COUNTRY_BY_CODE } from "@/lib/countries";
import { Flag } from "../shared/Flag";
import { Pending, StockRow, stockHref } from "./market";
import { SearchBox } from "./Search";
import { StarButton } from "./Star";

export function InterestsPage() {
  const me = useAccount();
  const router = useRouter();

  if (me.status === "loading") return <div className="skeleton mx-auto h-96 max-w-5xl rounded-3xl" />;
  if (!me.user)
    return (
      <section className="mx-auto max-w-xl rounded-3xl bg-white p-6 text-center shadow-card">
        <h1 className="text-2xl font-extrabold">관심 설정</h1>
        <Pending className="mt-4" title="로그인이 필요합니다">관심 국가와 관심 종목은 계정에 저장됩니다. 로그인하면 어느 브라우저에서든 같은 목록을 볼 수 있습니다.</Pending>
        <div className="mt-5 flex justify-center gap-2">
          <Link href="/login?next=%2Finterests" className="rounded-full px-5 py-2.5 text-sm font-bold ring-1 ring-line hover:bg-soft">
            로그인
          </Link>
          <Link href="/signup" className="rounded-full bg-accent px-5 py-2.5 text-sm font-bold text-white">
            회원가입
          </Link>
        </div>
      </section>
    );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">관심 설정</h1>
        <p className="text-sm text-muted">
          {me.user.demo ? "시연 모드: 이 브라우저에만 저장됩니다." : <><b className="text-ink-2">{me.user.label}</b> 계정에 저장됩니다.</>} 검색은 이동만 하고, ☆를 눌러야 등록됩니다.
        </p>
      </div>

      <section className="rounded-3xl bg-white p-5 shadow-card">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-extrabold">관심 국가</h2>
          <span className="text-xs text-muted">
            {me.countries.length}/{MAX_COUNTRIES}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">지구본에 노란색과 이름표로 표시되고, 탐색 화면의 첫 국가가 됩니다.</p>
        <SearchBox className="mt-3 max-w-md" stocks={null} countries placeholder="국가 검색 (예: 일본, ㅇㅂ, Germany)" onPickCountry={(code) => router.push(`/?country=${code}`)} />
        {me.countries.length ? (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {me.countries.map((code) => {
              const c = COUNTRY_BY_CODE.get(code);
              return (
                <li key={code} className="flex items-center gap-2 rounded-xl border border-line p-2 pl-3">
                  <Flag code={code} className="h-6 w-9" />
                  <Link href={`/?country=${code}`} className="min-w-0 flex-1 rounded-lg px-1 py-1 hover:bg-soft">
                    <span className="block truncate text-sm font-bold">{c?.name_ko ?? code}</span>
                    <span className="block truncate text-xs text-muted">{c?.name_en} · 지구본에서 보기</span>
                  </Link>
                  <StarButton kind="country" target={code} name={c?.name_ko ?? code} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted">
            아직 없습니다. 검색 결과의 ☆나 <Link href="/" className="font-semibold text-accent">지구본</Link> 국가 카드의 “☆ 관심 국가”를 누르세요.
          </p>
        )}
      </section>

      <section className="rounded-3xl bg-white p-5 shadow-card">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-extrabold">관심 종목</h2>
          <span className="text-xs text-muted">
            {me.stocks.length}/{MAX_STOCKS}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">한국(KOSPI·KOSDAQ)·미국 종목. 종목을 누르면 상세 화면으로 갑니다.</p>
        <SearchBox className="mt-3 max-w-md" stocks="all" placeholder="종목 검색 (예: 삼성전자, ㅅㅅㅈㅈ, 애플, AAPL)" onPickStock={(s) => router.push(stockHref(s.id))} />
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          {(["KR", "US"] as const).map((c) => {
            const list = me.stocks.filter((id) => stockCountry(id) === c);
            return (
              <div key={c}>
                <h3 className="flex items-center gap-2 text-sm font-extrabold">
                  <Flag code={c} className="h-4 w-6" />
                  {c === "KR" ? "한국" : "미국"} ({list.length})
                </h3>
                {list.length ? (
                  <ul className="mt-1 divide-y divide-line">
                    {list.map((id) => (
                      <StockRow key={id} id={id} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-muted">없음</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
