"use client";
import { useEffect, useState } from "react";
import type { ServiceStatus } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { formatDateTime, LANG_LABEL } from "@/lib/client/format";
import { previewPersonalClient } from "@/lib/client/personal";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useApp } from "@/components/providers/AppProvider";
import { StateBox } from "@/components/shared/ui";

const TIMEZONES = ["Asia/Seoul", "Asia/Tokyo", "America/New_York", "Europe/London", "UTC"];

export default function SettingsPage() {
  const { lang, timezone, setPrefs, mode, signedIn } = useApp();
  const [status, setStatus] = useState<ServiceStatus | null>(null);

  useEffect(() => {
    apiFetch<ServiceStatus>("/api/status").then((r) => setStatus(r.data)).catch(() => {});
  }, []);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-extrabold tracking-tight">설정</h1>

      <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="font-bold">표시</h2>
        <label className="flex items-center justify-between gap-2 text-sm">
          기사 표시 언어 (요약·번역)
          <select value={lang} onChange={(e) => setPrefs({ display_language: e.target.value as "ko" | "en" })} className="rounded-lg border border-line bg-white px-2 py-1.5">
            {(["ko", "en"] as const).map((l) => (
              <option key={l} value={l}>{LANG_LABEL[l]}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          시간대
          <select value={timezone} onChange={(e) => setPrefs({ timezone: e.target.value })} className="rounded-lg border border-line bg-white px-2 py-1.5">
            {TIMEZONES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted">화면 메뉴는 한국어로 제공됩니다. 시스템의 ‘동작 줄이기’ 설정을 켜면 지구본 자동 회전이 기본으로 꺼집니다.</p>
        {mode === "live" && !signedIn && <p className="text-xs text-warn">로그인하지 않으면 설정이 저장되지 않습니다.</p>}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
        <h2 className="font-bold">서비스 지원 범위</h2>
        {!status ? (
          <StateBox kind="loading" title="상태 확인 중" />
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">데이터 모드</dt>
            <dd>{status.mode === "demo" ? "시연 모드 (실제 뉴스 연결 준비 중)" : "실제 연동"}</dd>
            <dt className="text-muted">뉴스 분석 국가</dt>
            <dd>{status.news_countries.join(", ")} (사건·관련 국가 기준)</dd>
            <dt className="text-muted">기사·표시 언어</dt>
            <dd>{status.languages.map((l) => LANG_LABEL[l]).join(", ")}</dd>
            <dt className="text-muted">마지막 수집</dt>
            <dd>{status.last_ingested_at ? formatDateTime(status.last_ingested_at, timezone, lang) : "기록 없음"}</dd>
            <dt className="text-muted">시장 자산</dt>
            <dd>{status.market_instruments}개 (일별 종가)</dd>
          </dl>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
        <h2 className="font-bold">계정</h2>
        {mode === "demo" ? (
          <>
            <p className="text-muted">시연 모드에는 로그인이 없습니다. 관심 목록은 이 브라우저에만 저장됩니다.</p>
            <button
              onClick={() => {
                if (confirm("이 브라우저에 저장된 관심 목록을 모두 지울까요?")) {
                  previewPersonalClient.reset();
                  location.reload();
                }
              }}
              className="w-fit rounded-xl bg-white px-3.5 py-2 font-semibold ring-1 ring-line hover:bg-soft"
            >
              저장된 관심 목록 초기화
            </button>
          </>
        ) : signedIn ? (
          <button
            onClick={async () => {
              await getSupabaseBrowserClient().auth.signOut();
              window.location.assign(new URL("/", window.location.origin));
            }}
            className="w-fit rounded-xl bg-white px-3.5 py-2 font-semibold ring-1 ring-line hover:bg-soft"
          >
            로그아웃
          </button>
        ) : (
          <a href="/login" className="text-accent underline">로그인</a>
        )}
      </section>
    </div>
  );
}
