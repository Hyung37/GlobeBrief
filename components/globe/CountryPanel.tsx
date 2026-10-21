"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, type ArticleCard, type Category, type Country, type Instrument, type Interest, type NotificationItem } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { useApi, useAsync } from "@/lib/client/hooks";
import { formatDateTime, formatPrice } from "@/lib/client/format";
import { useApp } from "../providers/AppProvider";
import { ArticleRow, CATEGORY_LABEL, Chip, StateBox } from "../shared/ui";
import { Flag } from "../shared/Flag";
import { PriceChart } from "../market/PriceChart";
import { Sparkline } from "../market/Sparkline";

interface Props {
  country: Country;
  tab: "news" | "markets";
  category: Category | null;
  onTab(t: "news" | "markets"): void;
  onCategory(c: Category | null): void;
  onClose(): void;
}

/** Country card (design 2026-10-14): header · 주요 뉴스 / 증시 tabs · market strip · alert banner. */
export function CountryPanel({ country, tab, category, onTab, onCategory, onClose }: Props) {
  const { lang, timezone, mode, personal, signedIn } = useApp();
  const [chartId, setChartId] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), [country.code]);

  const newsQs = new URLSearchParams({ country: country.code, limit: "10" });
  if (category) newsQs.set("category", category);
  const newsUrl = tab === "news" && country.news_supported ? `/api/news?${newsQs}` : null;
  const { state: newsState, reload: reloadNews } = useApi<ArticleCard[]>(newsUrl);
  const { state: marketState, reload: reloadMarkets } = useApi<Instrument[]>(`/api/markets?country=${country.code}`);
  const { state: interestState, reload: reloadInterests } = useAsync(signedIn ? "interests" : null, () => personal.listInterests());
  const { state: notifState } = useAsync(signedIn ? `notif:${country.code}` : null, () => personal.listNotifications());

  const interests: Interest[] = useMemo(() => (interestState.status === "ok" ? interestState.data : []), [interestState]);
  const followed = useMemo(() => new Set(interests.map((i) => i.entity.id)), [interests]);

  // Extra pages are tied to the query that produced them.
  const [more, setMore] = useState<{ url: string; items: ArticleCard[]; next: string | null } | null>(null);
  const firstPage = newsState.status === "ok" ? newsState.data : null;
  const extra = more && more.url === newsUrl ? more : null;
  const items = firstPage ? [...firstPage.data, ...(extra?.items ?? [])] : [];
  const nextCursor = extra ? extra.next : (firstPage?.meta.next_cursor ?? null);
  const loadMore = async () => {
    if (!newsUrl || !nextCursor) return;
    const qs = new URLSearchParams(newsQs);
    qs.set("cursor", nextCursor);
    const r = await apiFetch<ArticleCard[]>(`/api/news?${qs}`);
    setMore({ url: newsUrl, items: [...(extra?.items ?? []), ...r.data], next: r.meta.next_cursor });
  };

  const instruments = marketState.status === "ok" ? marketState.data.data : [];
  const alert: NotificationItem | null = notifState.status === "ok" ? (notifState.data.items.find((n) => !n.read_at) ?? null) : null;

  const tabBtn = (t: "news" | "markets", label: string) => (
    <button
      role="tab"
      aria-selected={tab === t}
      onClick={() => onTab(t)}
      className={`relative px-3 pb-3 pt-1 text-[15px] font-semibold ${tab === t ? "text-accent" : "text-ink-2 hover:text-ink"}`}
    >
      {label}
      {tab === t && <span aria-hidden className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-accent" />}
    </button>
  );

  const sourceNote =
    mode === "demo"
      ? "예시 기사 · 시세 예시"
      : `마지막 수집 ${firstPage?.meta.last_ingested_at ? formatDateTime(firstPage.meta.last_ingested_at, timezone, lang) : "기록 없음"} · 15분 간격 수집 시도`;

  return (
    <section aria-labelledby="country-title" className="relative min-h-full rounded-2xl bg-white p-5 @container md:p-7">
      {/* Header */}
      <div className="flex items-start gap-3 @lg:gap-4">
        <div className="grid h-12 w-14 shrink-0 place-items-center rounded-xl bg-white ring-1 ring-line @lg:h-14 @lg:w-16">
          <Flag code={country.code} className="h-7 w-10 @lg:h-8 @lg:w-12" label />
        </div>
        <div className="min-w-0 flex-1 @lg:flex @lg:items-baseline @lg:gap-4">
          <h2 id="country-title" ref={heading} tabIndex={-1} className="text-2xl font-extrabold tracking-tight outline-none focus-visible:outline-none @lg:text-4xl">
            {lang === "ko" ? country.name_ko : country.name_en}
          </h2>
          <p className="mt-1 text-sm text-ink-2 @lg:mt-0 @lg:text-base">국가별 뉴스와 시장 정보</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 @lg:gap-4">
          <FollowCountry code={country.code} interests={interests} loaded={interestState.status === "ok"} onChange={reloadInterests} />
          <button onClick={onClose} aria-label="국가 선택 해제" className="grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-soft">
            <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-2 border-b border-line">
        <div role="tablist" className="flex gap-2">
          {tabBtn("news", "주요 뉴스")}
          {tabBtn("markets", "증시")}
        </div>
        <p className="pb-3 text-xs text-muted">{sourceNote}</p>
      </div>

      {tab === "news" && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-2xl font-extrabold tracking-tight">주요 뉴스</h3>
            {country.news_supported && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="분야 필터">
                {[null, ...CATEGORIES].map((c) => (
                  <button
                    key={c ?? "all"}
                    aria-pressed={category === c}
                    onClick={() => onCategory(c)}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${category === c ? "bg-accent text-white" : "bg-soft text-ink-2 ring-1 ring-line hover:bg-accent-soft"}`}
                  >
                    {c ? CATEGORY_LABEL[c] : "전체"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4">
            {!country.news_supported ? (
              <StateBox kind="unsupported" title="이 국가는 아직 뉴스 분석을 지원하지 않습니다">
                현재 지원: 대한민국·미국·일본 관련 기사 (한국어·영어). 국가 선택과 검색은 모든 국가에서 가능합니다.
              </StateBox>
            ) : newsState.status === "loading" ? (
              <StateBox kind="loading" title="뉴스 불러오는 중" />
            ) : newsState.status === "error" ? (
              <StateBox kind="error" title="뉴스를 불러오지 못했습니다" onRetry={newsState.error.retryable ? reloadNews : undefined}>
                {newsState.error.message}
              </StateBox>
            ) : items.length === 0 ? (
              <StateBox kind="empty" title="표시할 기사가 없습니다">
                {category ? "다른 분야를 선택해 보세요." : "아직 이 국가와 관련된 것으로 분석된 기사가 없습니다."}
              </StateBox>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((a) => (
                  <li key={a.id} className="py-4 first:pt-0">
                    <ArticleRow a={a} lang={lang} followed={followed} />
                  </li>
                ))}
              </ul>
            )}
            {nextCursor && (
              <button onClick={loadMore} className="mt-2 w-full rounded-xl bg-soft py-2 text-sm font-medium text-ink-2 ring-1 ring-line hover:bg-accent-soft">
                더 보기
              </button>
            )}
          </div>

          {/* Market strip */}
          <div className="mt-6 border-t border-line pt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-2xl font-extrabold tracking-tight">시장 정보</h3>
              <p className="text-xs text-muted">종가 기준{instruments.some((i) => i.is_synthetic) ? " · 예시 데이터" : ""}</p>
            </div>
            {marketState.status === "loading" && <div className="skeleton mt-3 h-24 rounded-xl" />}
            {marketState.status === "error" && (
              <div className="mt-3">
                <StateBox kind="error" title="시장 정보를 불러오지 못했습니다" onRetry={reloadMarkets} />
              </div>
            )}
            {marketState.status === "ok" &&
              (instruments.length === 0 ? (
                <p className="mt-3 text-sm text-muted">이 국가의 시장 데이터는 아직 지원하지 않습니다. 검증된 제공처가 확인된 자산만 표시합니다.</p>
              ) : (
                <div className="mt-3 grid grid-cols-1 divide-y divide-line @lg:grid-cols-3 @lg:divide-x @lg:divide-y-0">
                  {instruments.slice(0, 3).map((m) => (
                    <div key={m.id} className="py-2 @lg:px-3 @lg:py-0 @lg:first:pl-0 @lg:last:pr-0">
                      <Sparkline
                        instrument={m}
                        onOpen={() => {
                          setChartId(m.id);
                          onTab("markets");
                        }}
                      />
                    </div>
                  ))}
                </div>
              ))}
          </div>

          {alert && (
            <Link
              href={`/news/${encodeURIComponent(alert.article.id)}#why`}
              onClick={() => personal.markRead(alert.id)}
              className="mt-6 flex items-center gap-3 rounded-xl bg-soft px-5 py-4 ring-1 ring-line hover:bg-accent-soft"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-accent" fill="currentColor">
                <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0z" />
              </svg>
              <span className="flex-1 text-[15px] text-ink">
                {alert.matched.filter((m) => !m.removed).map((m) => m.entity.name[lang]).join(", ") || "관심 대상"}와 연결된{" "}
                {alert.article.countries.some((c) => c.code === country.code && c.role !== "background") ? "" : "해외 "}
                소식이 있어요.
              </span>
              <span className="whitespace-nowrap font-bold text-accent">근거 확인 ›</span>
            </Link>
          )}
        </>
      )}

      {tab === "markets" && (
        <div className="mt-6">
          {marketState.status === "loading" && <StateBox kind="loading" title="시장 정보 불러오는 중" />}
          {marketState.status === "error" && <StateBox kind="error" title="시장 정보를 불러오지 못했습니다" onRetry={reloadMarkets}>{marketState.error.message}</StateBox>}
          {marketState.status === "ok" &&
            (instruments.length === 0 ? (
              <StateBox kind="unsupported" title="이 국가의 시장 데이터는 아직 지원하지 않습니다">검증된 제공처가 확인된 자산만 표시합니다.</StateBox>
            ) : (
              <ul className="flex flex-col gap-3">
                {instruments.map((m) => (
                  <li key={m.id} className="rounded-xl ring-1 ring-line">
                    <button className="w-full rounded-xl p-4 text-left hover:bg-soft" aria-expanded={chartId === m.id} onClick={() => setChartId(chartId === m.id ? null : m.id)}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-base font-bold">
                          {m.name[lang]} <span className="text-xs font-normal text-muted">{m.exchange}:{m.symbol}</span>
                        </span>
                        {m.is_synthetic && <Chip tone="gray">시세 예시</Chip>}
                      </div>
                      {m.note && <p className="text-xs text-warn">{m.note[lang]}</p>}
                      <p className="mt-1 text-sm">
                        {m.latest ? (
                          <>
                            <b>{m.instrument_type === "index" ? m.latest.close.toLocaleString() : formatPrice(m.latest.close, m.currency, lang)}</b>{" "}
                            <span className="text-xs text-muted">종가 · {m.latest.trading_date} 기준 · {m.currency} · {m.provider}</span>
                          </>
                        ) : (
                          <span className="text-muted">저장된 가격 없음</span>
                        )}
                      </p>
                    </button>
                    {chartId === m.id && (
                      <div className="px-4 pb-4">
                        <PriceChart instrumentId={m.id} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </div>
      )}
    </section>
  );
}

/** Follow toggle for countries in the interest catalog (KR/US/JP initially). */
function FollowCountry({ code, interests, loaded, onChange }: { code: string; interests: Interest[]; loaded: boolean; onChange(): void }) {
  const { personal, signedIn, mode } = useApp();
  const [busy, setBusy] = useState(false);
  const entityId = `country-${code}`;
  if (!["KR", "US", "JP"].includes(code)) return null;
  if (mode === "live" && signedIn === false)
    return (
      <Link href="/login" className="rounded-xl px-4 py-2.5 text-sm font-bold text-accent ring-[1.5px] ring-accent">
        로그인 후 관심 등록
      </Link>
    );
  if (!loaded) return null;
  const interest = interests.find((i) => i.entity.id === entityId);
  return (
    <button
      disabled={busy}
      aria-pressed={!!interest}
      aria-label={interest ? "관심 등록됨" : "관심 등록"}
      onClick={async () => {
        setBusy(true);
        try {
          if (interest) await personal.deleteInterest(interest.id);
          else await personal.createInterest(entityId, { include_indirect: true, high_importance_only: false, notifications_enabled: true });
          onChange();
        } catch (e) {
          alert(e instanceof Error ? e.message : "처리하지 못했습니다.");
        } finally {
          setBusy(false);
        }
      }}
      className={`flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-bold @lg:px-5 ${interest ? "bg-accent text-white" : "text-accent ring-[1.5px] ring-accent hover:bg-accent-soft"}`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill={interest ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
      </svg>
      <span className="hidden @lg:inline">{interest ? "관심 등록됨" : "관심 등록"}</span>
    </button>
  );
}
