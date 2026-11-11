"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAsync } from "@/lib/client/hooks";
import { useApp } from "@/components/providers/AppProvider";
import { Gate } from "@/components/personal/Gate";
import { ArticleRow, MatchBadge, StateBox } from "@/components/shared/ui";

const PERIODS = [
  { key: "7d", label: "7일", ms: 7 * 86400_000 },
  { key: "30d", label: "30일", ms: 30 * 86400_000 },
  { key: "all", label: "전체", ms: Infinity },
] as const;

function FeedInner() {
  const { personal, lang, mode } = useApp();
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
      <StateBox kind="pending" title="관심 피드 준비 중">
        실제 뉴스 수집과 AI 분석이 연결되면, <Link href="/interests" className="text-accent underline">뉴스 알림 대상</Link>과 직접·간접으로 연결된 기사가 근거와 함께 표시됩니다.
      </StateBox>
    );
  if (state.status === "error") return <StateBox kind="error" title="피드를 불러오지 못했습니다" onRetry={reload}>{state.error.message}</StateBox>;
  if (!items || !interests) return <StateBox kind="loading" title="피드 불러오는 중" />;
  if (interests.length === 0)
    return (
      <StateBox kind="empty" title="등록한 관심 대상이 없습니다">
        <Link href="/interests" className="text-accent underline">관심 관리</Link>에서 국가·기업·산업·사건을 등록하세요.
      </StateBox>
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="관심 대상 필터">
        <button aria-pressed={entity === null} onClick={() => setEntity(null)} className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${entity === null ? "bg-accent text-white" : "bg-white text-ink-2 ring-1 ring-line hover:bg-accent-soft"}`}>
          전체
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
      <div className="flex gap-1" role="group" aria-label="기간">
        {PERIODS.map((p) => (
          <button key={p.key} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className={`rounded-lg px-2.5 py-1 text-xs font-medium ${period === p.key ? "bg-ink text-white" : "text-ink-2 hover:bg-soft"}`}>
            {p.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <StateBox kind="empty" title="이 조건에 맞는 기사가 없습니다">관심 등록 이전 기사는 최근 7일까지만 피드에 채워집니다.</StateBox>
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
                    <summary className="cursor-pointer text-sm font-semibold text-accent">왜 이 소식을 받았나요?</summary>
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
                      근거·관계 자료 자세히 보기 ›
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
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">관심 피드</h1>
      <p className="mb-4 text-sm text-ink-2">등록한 국가·기업·산업·사건과 연결된 기사를 최신순으로 보여줍니다.</p>
      <Gate>
        <FeedInner />
      </Gate>
    </div>
  );
}
