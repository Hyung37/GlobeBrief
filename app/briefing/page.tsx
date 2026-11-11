import { Pending } from "@/components/brief/market";

export default function Page() {
  return (
    <section className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-card">
      <h1 className="text-2xl font-extrabold">AI 브리핑</h1>
      <Pending className="mt-4" title="AI 브리핑 준비 중">
        실제 해외 기사 수집과 AI 요약·관련성 분석이 연결되면(일정표 2주차) 오늘의 핵심 요약·주요 이슈·시장 전망이 표시됩니다.
      </Pending>
    </section>
  );
}
