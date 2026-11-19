"use client";
import { Pending } from "@/components/brief/market";
import { useApp } from "@/components/providers/AppProvider";

export default function Page() {
  const { t } = useApp();
  return (
    <section className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-card">
      <h1 className="text-2xl font-extrabold">{t("AI 브리핑", "AI briefing")}</h1>
      <Pending className="mt-4" title={t("AI 브리핑 준비 중", "AI briefing coming soon")}>
        {t(
          "실제 해외 기사 수집과 AI 요약·관련성 분석이 연결되면(일정표 2주차) 오늘의 핵심 요약·주요 이슈·시장 전망이 표시됩니다.",
          "Once live news collection and AI summaries and relevance analysis are connected (week 2 of the schedule), today's key summary, top issues and market outlook will appear here.",
        )}
      </Pending>
    </section>
  );
}
