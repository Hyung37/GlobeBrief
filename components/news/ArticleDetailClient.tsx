"use client";
import Link from "next/link";
import { useEffect } from "react";
import type { Lang } from "@/lib/contracts/ai";
import type { ArticleDetail, MatchView } from "@/lib/contracts/domain";
import { useApi } from "@/lib/client/hooks";
import { formatDateTime, langName } from "@/lib/client/format";
import { countryName } from "@/lib/countries";
import { useApp } from "../providers/AppProvider";
import { AnalysisBadge, basisLabel, BasisBadge, MatchBadge, Meta, Pill, StateBox, SyntheticBadge } from "../shared/ui";
import { PriceChart } from "../market/PriceChart";

const ROLE_LABEL: Record<string, { ko: string; en: string }> = {
  occurrence: { ko: "발생지", en: "location" },
  participant: { ko: "당사국", en: "party" },
  background: { ko: "배경 언급", en: "background" },
  subject: { ko: "주체", en: "actor" },
  object: { ko: "대상", en: "target" },
};

export function ArticleDetailClient({ id, initialView }: { id: string; initialView?: "original" | Lang }) {
  const { t, lang, timezone, errorText } = useApp();
  const { state, reload } = useApi<ArticleDetail>(`/api/news/${encodeURIComponent(id)}`);
  // 제목 표시 언어: "auto" = 읽는 사람의 언어로 번역한 제목이 있으면 그것, 없으면 원제 (?view=original|ko|en으로 고정)
  const choice = initialView ?? "auto";

  // #summary / #why links arrive before the content exists; scroll once it has rendered.
  const loaded = state.status === "ok";
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (state.status === "loading" || state.status === "idle") return <StateBox kind="loading" title={t("기사 불러오는 중", "Loading article")} />;
  if (state.status === "error")
    return state.error.code === "NOT_FOUND" ? (
      <StateBox kind="empty" title={t("기사를 찾을 수 없습니다", "Article not found")} />
    ) : (
      <StateBox kind="error" title={t("기사를 불러오지 못했습니다", "Couldn't load the article")} onRetry={reload}>
        {errorText(state.error, "기사를 불러오지 못했습니다.", "Please try again.")}
      </StateBox>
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
        <Link href="/" className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink">{t("← 지구본으로 돌아가기", "← Back to the globe")}</Link>
      </nav>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {a.is_synthetic && <SyntheticBadge />}
          <BasisBadge basis={a.analysis_basis} />
          <AnalysisBadge status={a.analysis_status} />
        </div>
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight">{translation ? translation.title : a.title}</h1>
        {translation && <p className="text-sm text-muted">{t(`AI 번역 제목 · 원제: ${a.title}`, `AI-translated title · Original: ${a.title}`)}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm text-muted">
          <dt>{t("언론사", "Source")}</dt>
          <dd>
            {a.source}
            {a.source_country &&
              t(` (보도 출처 국가: ${countryName(a.source_country, lang)})`, ` (source country: ${countryName(a.source_country, lang)})`)}
          </dd>
          <dt>{t("발행", "Published")}</dt>
          <dd>{a.published_at ? formatDateTime(a.published_at, timezone, lang) : t("제공처가 발행 시각을 주지 않음", "Not provided by the source")}</dd>
          <dt>{t("수집", "Collected")}</dt>
          <dd>{formatDateTime(a.first_seen_at, timezone, lang)}</dd>
          {an && (
            <>
              <dt>{t("분석", "Analyzed")}</dt>
              <dd>
                <Meta items={[formatDateTime(an.analyzed_at, timezone, lang), an.model, an.prompt_version]} />
              </dd>
            </>
          )}
          <dt>{t("원문 언어", "Original language")}</dt>
          <dd>{langName(a.original_language, lang)}</dd>
        </dl>
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="w-fit text-sm text-accent underline">
          {t("원문 보기 ↗", "View original ↗")}
        </a>
      </header>

      {a.analysis_status === "pending" && (
        <StateBox kind="pending" title={t("AI 분석 대기 중", "AI analysis pending")}>
          {t(
            "기사 정보는 먼저 제공되며, 요약·번역·관련성 분석은 완료 후 표시됩니다.",
            "Article details are shown first; the summary, translation and relevance analysis appear once complete.",
          )}
        </StateBox>
      )}
      {a.analysis_status === "failed" && (
        <StateBox kind="error" title={t("AI 분석 결과가 검증을 통과하지 못했습니다", "The AI analysis did not pass validation")}>
          {t(
            "결과를 공개하지 않고 재시도 대기 중입니다. 원문 링크는 이용할 수 있습니다.",
            "The result is withheld while a retry is pending. The original link is still available.",
          )}
        </StateBox>
      )}
      {a.analysis_status === "disabled" && (
        <StateBox kind="unsupported" title={t("AI 분석이 일시 중지되었습니다", "AI analysis is paused")}>
          {t("비용 한도 또는 설정에 따라 새 분석이 중단된 상태입니다.", "New analysis is stopped due to the cost limit or settings.")}
        </StateBox>
      )}

      {an && summary && (
        <section id="summary" aria-labelledby="sum" className="scroll-mt-28 rounded-xl bg-accent-soft/60 p-5 ring-1 ring-accent/15">
          <h2 id="sum" className="font-bold">
            {t("AI 요약", "AI summary")}{" "}
            <span className="text-xs font-normal text-muted">
              ({basisLabel(a.analysis_basis, lang)}
              {an.analyzed_range.truncated ? t(" · 일부만 분석", " · partially analyzed") : ""})
            </span>
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {summary.key_points.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            {t(
              "AI가 확보된 내용만으로 작성한 요약입니다. 기사 속 주장이며 서비스가 사실로 검증한 내용이 아닙니다.",
              "This summary was written by AI from the available content only. These are claims in the article, not facts verified by this service.",
            )}
          </p>
        </section>
      )}

      {/* 본문: 언론사가 피드로 준 요약문 — 승인된 회원(수업 관계자)에게만 (lib/news/display.ts). 본문 번역은 하지 않는다(제목만) */}
      <section aria-labelledby="body" className="rounded-xl bg-soft p-5 ring-1 ring-line">
        <h2 id="body" className="text-sm font-bold">
          {t("기사 내용", "Article content")}{" "}
          <span className="text-xs font-normal text-muted">{t("(언론사 제공 요약 · 원문 언어)", "(summary from the publisher · original language)")}</span>
        </h2>
        {a.text ? <p className="mt-2 whitespace-pre-wrap leading-relaxed">{a.text}</p> : <p className="mt-2 text-sm text-muted">{t("언론사가 제목만 제공했습니다.", "The publisher provided only the title.")}</p>}
        <p className="mt-3 text-xs text-muted">
          {t(`저작권은 ${a.source}에 있습니다. 전문은 `, `Copyright belongs to ${a.source}. For the full text, `)}
          <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">
            {t("원문 읽기 ↗", "read the original ↗")}
          </a>
        </p>
      </section>

      {an && (
        <section id="why" aria-labelledby="why-h" className="flex scroll-mt-28 flex-col gap-3">
          <h2 id="why-h" className="text-lg font-bold">{t("관련 대상과 연결 근거", "Related topics and evidence")}</h2>
          <p className="text-xs text-muted">
            {t(
              "관련성 수준은 연결의 명확성입니다. 사실일 확률이나 주가 방향을 뜻하지 않습니다.",
              "Relevance shows how clear the link is. It does not mean the probability of being true or the direction of stock prices.",
            )}
          </p>
          {linked.length === 0 && <StateBox kind="empty" title={t("관심 카탈로그와 연결된 대상이 없습니다", "No linked topics in the catalog")} />}
          {linked.map((m) => (
            <MatchCard key={m.entity.id} m={m} lang={lang} />
          ))}
          {unlinked.length > 0 && (
            <details className="rounded-xl p-4 text-sm ring-1 ring-line">
              <summary className="cursor-pointer text-muted">
                {t(`연결하지 않은 대상 ${unlinked.length}개 (근거 부족·무관)`, `${unlinked.length} unlinked topics (insufficient evidence or unrelated)`)}
              </summary>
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
            <h3 className="font-semibold">{t("관련 국가", "Related countries")}</h3>
            <p className="text-muted">
              {an.countries
                .map((c) => (lang === "en" ? `${countryName(c.code, lang)} (${ROLE_LABEL[c.role]?.en ?? c.role})` : `${countryName(c.code, lang)}(${ROLE_LABEL[c.role]?.ko})`))
                .join(", ") || t("추출된 국가 없음", "No countries extracted")}
            </p>
          </div>
        </section>
      )}

      {a.instrument_ids.length > 0 && (
        <section aria-labelledby="mkt" className="flex flex-col gap-2">
          <h2 id="mkt" className="font-bold">{t("관련 자산 가격", "Related asset prices")}</h2>
          {a.instrument_ids.map((iid) => (
            <PriceChart key={iid} instrumentId={iid} articleAt={a.published_at} />
          ))}
        </section>
      )}
    </article>
  );
}

function MatchCard({ m, lang }: { m: MatchView; lang: Lang }) {
  const { t } = useApp();
  return (
    <div className="rounded-xl p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-center gap-2">
        <b>{m.entity.name[lang]}</b>
        <MatchBadge type={m.type} relevance={m.relevance} />
        {m.importance === "high" && <Pill cls="border-line text-muted">{t("중요도 높음", "High importance")}</Pill>}
      </div>
      <details className="mt-1" open>
        <summary className="cursor-pointer text-sm text-accent">{t("왜 이 소식이 연결되었나요?", "Why is this story linked?")}</summary>
        <div className="mt-2 space-y-2 text-sm">
          <p>
            <span className="text-xs text-muted">{t("AI 해석: ", "AI interpretation: ")}</span>
            {m.explanation[lang]}
          </p>
          {m.uncertainty && <p className="text-xs text-warn">{t(`불확실성: ${m.uncertainty}`, `Uncertainty: ${m.uncertainty}`)}</p>}
          {m.evidence.length > 0 && (
            <div>
              <p className="text-xs text-muted">{t("기사 속 근거 (원문 일부 인용)", "Evidence in the article (quoted from the original)")}</p>
              <ul className="mt-1 space-y-1">
                {m.evidence.map((e) => (
                  <li key={e.id}>
                    <blockquote className="border-l-2 border-accent pl-2 italic">“{e.quote}”</blockquote>
                    <span className="text-[11px] text-muted">
                      {e.field === "title" ? t("제목", "Title") : t("본문", "Body")}{" "}
                      {t(`${e.start}~${e.end}자`, `chars ${e.start}–${e.end}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {m.relations.length > 0 && (
            <div>
              <p className="text-xs text-muted">{t("사용한 관계 자료", "Relationship data used")}</p>
              <ul className="mt-1 space-y-1">
                {m.relations.map((r) => (
                  <li key={r.id} className="rounded-lg bg-soft p-2.5">
                    {r.from[lang]} → <span className="text-muted">{r.relation_type}</span> → {r.to[lang]}
                    <Meta
                      className="text-xs text-muted"
                      items={[
                        r.evidence_text,
                        r.verified_at && t(`확인일 ${r.verified_at}`, `Verified ${r.verified_at}`),
                        r.synthetic && t("시연용 가상 관계", "Synthetic demo relationship"),
                        r.evidence_url && (
                          <a href={r.evidence_url} target="_blank" rel="noopener noreferrer" className="underline">
                            {t("출처", "Source")}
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
