"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Lang } from "@/lib/contracts/ai";
import type { ArticleDetail, MatchView } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { formatDateTime, LANG_LABEL } from "@/lib/client/format";
import { countryName } from "@/lib/countries";
import { useApp } from "../providers/AppProvider";
import { AnalysisBadge, BASIS_LABEL, BasisBadge, MatchBadge, Meta, Pill, StateBox, SyntheticBadge } from "../shared/ui";
import { PriceChart } from "../market/PriceChart";

const ROLE_LABEL: Record<string, string> = {
  occurrence: "발생지",
  participant: "당사국",
  background: "배경 언급",
  subject: "주체",
  object: "대상",
};

export function ArticleDetailClient({ id, initialView }: { id: string; initialView?: "original" | Lang }) {
  const { lang, timezone } = useApp();
  const { state, reload } = useApi<ArticleDetail>(`/api/news/${encodeURIComponent(id)}`);
  // "auto" = the reader's language when a translation exists, else the original.
  const [choice, setView] = useState<"auto" | "original" | Lang>(initialView ?? "auto");

  // #summary / #why links arrive before the content exists; scroll once it has rendered.
  const loaded = state.status === "ok";
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (state.status === "loading" || state.status === "idle") return <StateBox kind="loading" title="기사 불러오는 중" />;
  if (state.status === "error")
    return state.error.code === "NOT_FOUND" ? (
      <StateBox kind="empty" title="기사를 찾을 수 없습니다" />
    ) : (
      <StateBox kind="error" title="기사를 불러오지 못했습니다" onRetry={reload}>{state.error.message}</StateBox>
    );

  const a = state.data.data;
  const view: "original" | Lang =
    choice !== "auto" ? choice : a.original_language !== lang && a.analysis?.translations[lang] ? lang : "original";
  const an = a.analysis;
  const translation = view !== "original" ? an?.translations[view] : undefined;
  const summary = an?.summaries[lang];
  const linked = (an?.matches ?? []).filter((m) => m.type === "direct" || m.type === "indirect");
  const unlinked = (an?.matches ?? []).filter((m) => m.type === "none" || m.type === "insufficient");

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 rounded-2xl bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
      <nav className="text-sm">
        <Link href="/" className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink">← 지구본으로 돌아가기</Link>
      </nav>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {a.is_synthetic && <SyntheticBadge />}
          <BasisBadge basis={a.analysis_basis} />
          <AnalysisBadge status={a.analysis_status} />
        </div>
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight">{translation ? translation.title : a.title}</h1>
        {translation && <p className="text-sm text-muted">원제: {a.title}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-muted">
          <dt>언론사</dt>
          <dd>
            {a.source}
            {a.source_country && ` (보도 출처 국가: ${countryName(a.source_country, lang)})`}
          </dd>
          <dt>발행</dt>
          <dd>{a.published_at ? formatDateTime(a.published_at, timezone, lang) : "제공처가 발행 시각을 주지 않음"}</dd>
          <dt>수집</dt>
          <dd>{formatDateTime(a.first_seen_at, timezone, lang)}</dd>
          {an && (
            <>
              <dt>분석</dt>
              <dd>
                <Meta items={[formatDateTime(an.analyzed_at, timezone, lang), an.model, an.prompt_version]} />
              </dd>
            </>
          )}
          <dt>원문 언어</dt>
          <dd>{LANG_LABEL[a.original_language]}</dd>
        </dl>
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="w-fit text-sm text-accent underline">
          원문 보기 ↗
        </a>
      </header>

      {a.analysis_status === "pending" && <StateBox kind="pending" title="AI 분석 대기 중">기사 정보는 먼저 제공되며, 요약·번역·관련성 분석은 완료 후 표시됩니다.</StateBox>}
      {a.analysis_status === "failed" && <StateBox kind="error" title="AI 분석 결과가 검증을 통과하지 못했습니다">결과를 공개하지 않고 재시도 대기 중입니다. 원문 링크는 이용할 수 있습니다.</StateBox>}
      {a.analysis_status === "disabled" && <StateBox kind="unsupported" title="AI 분석이 일시 중지되었습니다">비용 한도 또는 설정에 따라 새 분석이 중단된 상태입니다.</StateBox>}

      {an && summary && (
        <section id="summary" aria-labelledby="sum" className="scroll-mt-28 rounded-xl bg-accent-soft/60 p-5 ring-1 ring-accent/15">
          <h2 id="sum" className="font-bold">AI 요약 <span className="text-xs font-normal text-muted">({BASIS_LABEL[a.analysis_basis]}{an.analyzed_range.truncated ? " · 일부만 분석" : ""})</span></h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {summary.key_points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">AI가 확보된 내용만으로 작성한 요약입니다. 기사 속 주장이며 서비스가 사실로 검증한 내용이 아닙니다.</p>
        </section>
      )}

      {!a.is_synthetic ? (
        // 언론사 기사: 본문·번역 본문은 저작권 때문에 싣지 않는다 (lib/news/display.ts). 제목 번역은 위 제목에
        <section aria-labelledby="body" className="rounded-xl bg-soft p-5 text-sm ring-1 ring-line">
          <h2 id="body" className="font-bold">기사 본문</h2>
          <p className="mt-1 text-muted">
            기사 본문은 언론사의 저작물이라 이 서비스에 싣지 않습니다.{" "}
            <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">
              {a.source}에서 원문 읽기 ↗
            </a>
          </p>
        </section>
      ) : (
      <section aria-labelledby="body">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="body" className="font-bold">본문</h2>
          <div className="flex gap-1" role="group" aria-label="표시 언어">
            <button aria-pressed={view === "original"} onClick={() => setView("original")} className={`rounded px-2 py-1 text-xs ${view === "original" ? "bg-accent text-white" : "border border-line text-muted"}`}>
              원문 ({LANG_LABEL[a.original_language]})
            </button>
            {(["ko", "en"] as Lang[])
              .filter((l) => l !== a.original_language)
              .map((l) => (
                <button
                  key={l}
                  disabled={!an?.translations[l]}
                  aria-pressed={view === l}
                  onClick={() => setView(l)}
                  className={`rounded px-2 py-1 text-xs disabled:opacity-40 ${view === l ? "bg-accent text-white" : "border border-line text-muted"}`}
                >
                  AI 번역 ({LANG_LABEL[l]})
                </button>
              ))}
          </div>
        </div>
        <div className="mt-2 rounded-xl bg-soft p-5 leading-relaxed ring-1 ring-line">
          {view === "original" ? (
            a.text ? <p className="whitespace-pre-wrap">{a.text}</p> : <p className="text-muted">본문을 확보하지 못했습니다(제목만 제공). 원문 링크에서 확인하세요.</p>
          ) : translation?.text ? (
            <>
              <Pill cls="border-line text-muted">AI 번역 · 범위: {translation.scope === "full_text" ? "본문 전체" : translation.scope === "excerpt" ? "제공된 발췌" : "제목"}</Pill>
              <p className="mt-2 whitespace-pre-wrap">{translation.text}</p>
            </>
          ) : (
            <p className="text-muted">확보한 본문이 없어 제목만 번역했습니다. 전체 번역은 제공하지 않습니다.</p>
          )}
        </div>
      </section>
      )}

      {an && (
        <section id="why" aria-labelledby="why-h" className="flex scroll-mt-28 flex-col gap-3">
          <h2 id="why-h" className="text-lg font-bold">관련 대상과 연결 근거</h2>
          <p className="text-xs text-muted">관련성 수준은 연결의 명확성입니다. 사실일 확률이나 주가 방향을 뜻하지 않습니다.</p>
          {linked.length === 0 && <StateBox kind="empty" title="관심 카탈로그와 연결된 대상이 없습니다" />}
          {linked.map((m) => (
            <MatchCard key={m.entity.id} m={m} lang={lang} />
          ))}
          {unlinked.length > 0 && (
            <details className="rounded-xl p-4 text-sm ring-1 ring-line">
              <summary className="cursor-pointer text-muted">연결하지 않은 대상 {unlinked.length}개 (근거 부족·무관)</summary>
              <ul className="mt-2 space-y-2">
                {unlinked.map((m) => (
                  <li key={m.entity.id}>
                    <MatchBadge type={m.type} /> <b>{m.entity.name[lang]}</b>: {m.explanation[lang]}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="text-sm">
            <h3 className="font-semibold">관련 국가</h3>
            <p className="text-muted">
              {an.countries.map((c) => `${countryName(c.code, lang)}(${ROLE_LABEL[c.role]})`).join(", ") || "추출된 국가 없음"}
            </p>
          </div>
        </section>
      )}

      {a.instrument_ids.length > 0 && (
        <section aria-labelledby="mkt" className="flex flex-col gap-2">
          <h2 id="mkt" className="font-bold">관련 자산 가격</h2>
          {a.instrument_ids.map((iid) => (
            <PriceChart key={iid} instrumentId={iid} articleAt={a.published_at} />
          ))}
        </section>
      )}
    </article>
  );
}

function MatchCard({ m, lang }: { m: MatchView; lang: Lang }) {
  return (
    <div className="rounded-xl p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-center gap-2">
        <b>{m.entity.name[lang]}</b>
        <MatchBadge type={m.type} relevance={m.relevance} />
        {m.importance === "high" && <Pill cls="border-line text-muted">중요도 높음</Pill>}
      </div>
      <details className="mt-1" open>
        <summary className="cursor-pointer text-sm text-accent">왜 이 소식이 연결되었나요?</summary>
        <div className="mt-2 space-y-2 text-sm">
          <p>
            <span className="text-xs text-muted">AI 해석: </span>
            {m.explanation[lang]}
          </p>
          {m.uncertainty && <p className="text-xs text-warn">불확실성: {m.uncertainty}</p>}
          {m.evidence.length > 0 && (
            <div>
              <p className="text-xs text-muted">기사 속 근거 (원문 일부 인용)</p>
              <ul className="mt-1 space-y-1">
                {m.evidence.map((e) => (
                  <li key={e.id}>
                    <blockquote className="border-l-2 border-accent pl-2 italic">“{e.quote}”</blockquote>
                    <span className="text-[11px] text-muted">
                      {e.field === "title" ? "제목" : "본문"} {e.start}~{e.end}자
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {m.relations.length > 0 && (
            <div>
              <p className="text-xs text-muted">사용한 관계 자료</p>
              <ul className="mt-1 space-y-1">
                {m.relations.map((r) => (
                  <li key={r.id} className="rounded-lg bg-soft p-2.5">
                    {r.from[lang]} → <span className="text-muted">{r.relation_type}</span> → {r.to[lang]}
                    <Meta
                      className="text-xs text-muted"
                      items={[
                        r.evidence_text,
                        r.verified_at && `확인일 ${r.verified_at}`,
                        r.synthetic && "시연용 가상 관계",
                        r.evidence_url && (
                          <a href={r.evidence_url} target="_blank" rel="noopener noreferrer" className="underline">
                            출처
                          </a>
                        ),
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
