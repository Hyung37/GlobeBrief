import type { Metadata } from "next";
import { Clause, LegalPage, Table } from "@/components/shared/LegalPage";
import { DATA_CREDITS, OSS_CREDITS, PYTHON_OSS_CREDITS, type OssCredit } from "@/lib/legal/credits";

export const metadata: Metadata = { title: "자료 출처·오픈소스 · GlobeBrief" };

const ext = (url: string, label: string) => (
  <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
    {label}
  </a>
);

const ossRows = (list: OssCredit[]) => list.map((c) => [ext(c.url, c.name), c.license]);

export default function CreditsPage() {
  return (
    <LegalPage title="자료 출처·오픈소스" dated={false}>
      <p>GlobeBrief는 아래 자료와 오픈소스 소프트웨어를 이용합니다. 각 자료의 권리는 해당 제공처에 있습니다.</p>

      {DATA_CREDITS.map((g) => (
        <Clause key={g.title} title={g.title}>
          <Table head={["제공처", "쓰는 곳", "권리·이용 조건"]} rows={g.items.map((i) => [ext(i.url, i.name), i.use, i.terms])} />
        </Clause>
      ))}

      <Clause title="오픈소스 소프트웨어 — 웹">
        <Table head={["패키지", "라이선스"]} rows={ossRows(OSS_CREDITS)} />
      </Clause>
      <Clause title="오픈소스 소프트웨어 — AI 서비스">
        <Table head={["패키지", "라이선스"]} rows={ossRows(PYTHON_OSS_CREDITS)} />
        <p className="text-xs text-muted">각 라이선스 전문은 패키지 저장소에서 볼 수 있습니다. 이 밖에 위 패키지가 내부적으로 쓰는 패키지(three-globe 등)도 각자의 오픈소스 라이선스를 따릅니다.</p>
      </Clause>
    </LegalPage>
  );
}
