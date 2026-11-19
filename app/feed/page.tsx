"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAsync } from "@/lib/client/hooks";
import { useApp } from "@/components/providers/AppProvider";
import { Gate } from "@/components/personal/Gate";
import { ArticleRow, MatchBadge, StateBox } from "@/components/shared/ui";

const PERIODS = [
  { key: "7d", label: { ko: "7일", en: "7 days" }, ms: 7 * 86400_000 },
  { key: "30d", label: { ko: "30일", en: "30 days" }, ms: 30 * 86400_000 },
  { key: "all", label: { ko: "전체", en: "All" }, ms: Infinity },
] as const;

function FeedInner() {
  const { personal, lang, mode, t, errorText } = useApp();
  const [entity, setEntity] = useState<string | null>(null);
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("7d");
  const { state, reload } = useAsync(`feed:${entity ?? ""}`, () =>
    Promise.all([personal.listInterests(), personal.listFeed(entity ?? undefined)]),
  );
  const [interests, items] = state.status === "ok" ? state.data : [null, null];
  const followed = useMemo(() => new Set((interests ?? []).map((i) => i.entity.id)), [interests]);

  const visible = useMemo(() => {
    const p = PERIODS.find((x) => x.key === period)!;
    // eslint-disable-next-line react-hooks/purity
    const cutoff = Date.now() - p.ms;
    return (items ?? []).filter((f) => Date.parse(f.article.published_at ?? f.article.first_seen_at) >= cutoff);
  }, [items, period]);

  if (mode === "demo")
    return (
      <StateBox kind="pending" title={t("관심 피드 준비 중", "My feed coming soon")}>
        {t("실제 뉴스 수집과 AI 분석이 연결되면, ", "Once live news collection and AI analysis are connected, articles directly or indirectly linked to your ")}
        <Link href="/interests" className="text-accent underline">
          {t("뉴스 알림 대상", "news alert topics")}
        </Link>
        {t("과 직접·간접으로 연결된 기사가 근거와 함께 표시됩니다.", " will appear here with evidence.")}
      </StateBox>
    );
  if (state.status === "error")
    return (
      <StateBox kind="error" title={t("피드를 불러오지 못했습니다", "Couldn't load your feed")} onRetry={reload}>
        {errorText(state.error, "피드를 불러오지 못했습니다.", "Please try again.")}
      </StateBox>
    );
  if (!items || !interests) return <StateBox kind="loading" title={t("피드 불러오는 중", "Loading feed")} />;
  if (interests.length === 0)
    return (
      <StateBox kind="empty" title={t("등록한 관심 대상이 없습니다", "You're not following anything yet")}>
        {t("", "Follow countries, companies, industries and events in ")}
        <Link href="/interests" className="text-accent underline">
          {t("관심 관리", "Manage interests")}
        </Link>
        {t("에서 국가·기업·산업·사건을 등록하세요.", ".")}
      </StateBox>
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label={t("관심 대상 필터", "Filter by topic")}>
        <button aria-pressed={entity === null} onClick={() => setEntity(null)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${entity === null ? "bg-accent text-white" : "bg-white text-ink-2 ring-1 ring-line hover:bg-accent-soft"}`}>
          {t("전체", "All")}
        </button>
        {interests.map((i) => (
          <button
            key={i.id}
            aria-pressed={entity === i.entity.id}
            onClick={() => setEntity(i.entity.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${entity === i.entity.id ? "bg-accent text-white" : "bg-white text-ink-2 ring-1 ring-line hover:bg-accent-soft"}`}
          >
            {i.entity.name[lang]}
          </button>
        ))}
      </div>
      <div className="flex gap-1" role="group" aria-label={t("기간", "Period")}>
        {PERIODS.map((p) => (
          <button key={p.key} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={`rounded-lg px-2.5 py-1 text-xs font-medium ${period === p.key ? "bg-ink text-white" : "text-ink-2 hover:bg-soft"}`}>
            {p.label[lang]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <StateBox kind="empty" title={t("이 조건에 맞는 기사가 없습니다", "No articles match these filters")}>
          {t("관심 등록 이전 기사는 최근 7일까지만 피드에 채워집니다.", "Articles from before you followed a topic are only filled in for the last 7 days.")}
        </StateBox>
      ) : (
        <ul className="divide-y divide-line rounded-2xl bg-white px-5 shadow-[var(--shadow-card)] sm:px-6">
          {visible.map((f) => (
            <li key={f.id} className="py-5">
              <ArticleRow
                a={f.article}
                lang={lang}
                followed={followed}
                extra={
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-sm font-semibold text-accent">{t("왜 이 소식을 받았나요?", "Why am I seeing this?")}</summary>
                    <ul className="mt-2 space-y-1.5 rounded-xl bg-soft p-3 text-ink-2">
                      {f.matched.map((m) => (
                        <li key={m.interest_id} className="flex flex-wrap items-center gap-1.5">
                          <b className="text-ink">{m.entity.name[lang]}</b>
                          <MatchBadge type={m.type} relevance={m.relevance} />
                          <span>{m.explanation[lang]}</span>
                        </li>
                      ))}
                    </ul>
                    <Link href={`/news/${encodeURIComponent(f.article.id)}#why`} className="mt-1.5 inline-block text-xs font-semibold text-accent">
                      {t("근거·관계 자료 자세히 보기 ›", "See evidence and relationship data ›")}
                    </Link>
                  </details>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function FeedPage() {
  const { t } = useApp();
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">{t("관심 피드", "My feed")}</h1>
      <p className="mb-4 text-sm text-ink-2">
        {t("등록한 국가·기업·산업·사건과 연결된 기사를 최신순으로 보여줍니다.", "Articles linked to the countries, companies, industries and events you follow, newest first.")}
      </p>
      <Gate>
        <FeedInner />
      </Gate>
    </div>
  );
}
