"use client";
// 자료 출처·오픈소스 화면 본문 (표시 언어를 따른다). 메타데이터는 page.tsx(서버)에 있다.
import { Clause, LegalPage, Table } from "@/components/shared/LegalPage";
import { useApp } from "@/components/providers/AppProvider";
import { DATA_CREDITS, OSS_CREDITS, PYTHON_OSS_CREDITS, type OssCredit } from "@/lib/legal/credits";

const ext = (url: string, label: string) => (
  <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
    {label}
  </a>
);

const ossRows = (list: OssCredit[]) => list.map((c) => [ext(c.url, c.name), c.license]);

export function CreditsContent() {
  const { t, lang } = useApp();
  const ossHead = [t("패키지", "Package"), t("라이선스", "License")];
  return (
    <LegalPage title={t("자료 출처·오픈소스", "Data sources & open source")} dated={false} koreanOnly={false}>
      <p>
        {t(
          "GlobeBrief는 아래 자료와 오픈소스 소프트웨어를 이용합니다. 각 자료의 권리는 해당 제공처에 있습니다.",
          "GlobeBrief uses the data and open-source software below. Rights to each source belong to its provider.",
        )}
      </p>

      {DATA_CREDITS.map((g) => (
        <Clause key={g.title.ko} title={g.title[lang]}>
          <Table
            head={[t("제공처", "Provider"), t("쓰는 곳", "Used for"), t("권리·이용 조건", "Rights and terms")]}
            rows={g.items.map((i) => [ext(i.url, lang === "en" ? (i.nameEn ?? i.name) : i.name), i.use[lang], i.terms[lang]])}
          />
        </Clause>
      ))}

      <Clause title={t("오픈소스 소프트웨어 — 웹", "Open-source software — web")}>
        <Table head={ossHead} rows={ossRows(OSS_CREDITS)} />
      </Clause>
      <Clause title={t("오픈소스 소프트웨어 — AI 서비스", "Open-source software — AI service")}>
        <Table head={ossHead} rows={ossRows(PYTHON_OSS_CREDITS)} />
        <p className="text-xs text-muted">
          {t(
            "각 라이선스 전문은 패키지 저장소에서 볼 수 있습니다. 이 밖에 위 패키지가 내부적으로 쓰는 패키지(three-globe 등)도 각자의 오픈소스 라이선스를 따릅니다.",
            "The full text of each license is in the package's repository. Packages used internally by the ones above (such as three-globe) follow their own open-source licenses.",
          )}
        </p>
      </Clause>
    </LegalPage>
  );
}
