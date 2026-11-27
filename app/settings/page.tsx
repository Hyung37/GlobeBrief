"use client";
import { useEffect, useState } from "react";
import type { ServiceStatus } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { formatDateTime, LANG_LABEL } from "@/lib/client/format";
import { logout } from "@/lib/client/account";
import { useApp } from "@/components/providers/AppProvider";
import { StateBox } from "@/components/shared/ui";
import { DeleteAccount } from "@/components/brief/DeleteAccount";
import { ChangePassword } from "@/components/brief/ChangePassword";
import { LegalLinks } from "@/components/shared/LegalLinks";

const TIMEZONES = ["Asia/Seoul", "Asia/Tokyo", "America/New_York", "Europe/London", "UTC"];

export default function SettingsPage() {
  const { lang, timezone, setPrefs, mode, signedIn, t } = useApp();
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  // 지원 언어 목록은 표시 언어로 (언어 고르기 메뉴의 항목은 각 언어 고유 이름 그대로)
  const langName = (l: "ko" | "en") => (l === "ko" ? t("한국어", "Korean") : "English");

  useEffect(() => {
    apiFetch<ServiceStatus>("/api/status").then((r) => setStatus(r.data)).catch(() => {});
  }, []);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-extrabold tracking-tight">{t("설정", "Settings")}</h1>

      <section className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
        <h2 className="font-bold">{t("표시", "Display")}</h2>
        <label className="flex items-center justify-between gap-2 text-sm">
          {t("표시 언어 (화면·기사 요약)", "Display language (screens and article summaries)")}
          <select value={lang} onChange={(e) => setPrefs({ display_language: e.target.value as "ko" | "en" })} className="rounded-lg border border-line bg-white px-2 py-1.5">
            {(["ko", "en"] as const).map((l) => (
              <option key={l} value={l}>{LANG_LABEL[l]}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          {t("시간대", "Time zone")}
          <select value={timezone} onChange={(e) => setPrefs({ timezone: e.target.value })} className="rounded-lg border border-line bg-white px-2 py-1.5">
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted">
          {t("시스템의 ‘동작 줄이기’ 설정을 켜면 지구본 자동 회전이 기본으로 꺼집니다.", "If your system’s “Reduce motion” setting is on, the globe doesn’t auto-rotate by default.")}
        </p>
        {mode === "live" && !signedIn && (
          <p className="text-xs text-warn">
            {t(
              "로그인하지 않으면 시간대는 저장되지 않습니다. 표시 언어는 이 브라우저에 기억됩니다.",
              "Without logging in, your time zone isn’t saved. Your display language is remembered in this browser.",
            )}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
        <h2 className="font-bold">{t("서비스 지원 범위", "Service coverage")}</h2>
        {!status ? (
          <StateBox kind="loading" title={t("상태 확인 중", "Checking status")} />
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">{t("데이터 모드", "Data mode")}</dt>
            <dd>{status.mode === "demo" ? t("시연 모드 (실제 뉴스 연결 준비 중)", "Demo mode (live news not connected yet)") : t("실제 연동", "Live")}</dd>
            <dt className="text-muted">{t("뉴스 분석 국가", "News countries")}</dt>
            <dd>
              {status.news_countries.join(", ")} {t("(사건·관련 국가 기준)", "(by event and related country)")}
            </dd>
            <dt className="text-muted">{t("기사·표시 언어", "Article and display languages")}</dt>
            <dd>{status.languages.map(langName).join(", ")}</dd>
            <dt className="text-muted">{t("마지막 수집", "Last collected")}</dt>
            <dd>{status.last_ingested_at ? formatDateTime(status.last_ingested_at, timezone, lang) : t("기록 없음", "None yet")}</dd>
            <dt className="text-muted">{t("시장 자산", "Market instruments")}</dt>
            <dd>{t(`${status.market_instruments}개 (일별 종가)`, `${status.market_instruments} (daily close)`)}</dd>
          </dl>
        )}
      </section>

      {mode !== "demo" && signedIn && (
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
          <h2 className="font-bold">{t("비밀번호 변경", "Change password")}</h2>
          <ChangePassword />
        </section>
      )}

      {mode !== "demo" && signedIn ? (
        // 로그아웃·회원 탈퇴는 각자 카드로 (넓은 화면에서는 좌우로 나란히)
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
            <h2 className="font-bold">{t("로그아웃", "Log out")}</h2>
            <p className="text-xs text-muted">{t("이 기기에서 로그인을 끝냅니다. 관심 설정은 그대로 남습니다.", "Ends your session on this device. Your interest settings stay as they are.")}</p>
            <button
              onClick={async () => {
                // 서버 로그아웃: 이 기기 세션만 끊고 로그인 유지 표시(gb_session)도 지운다
                await logout().catch(() => {});
                window.location.assign(new URL("/", window.location.origin));
              }}
              className="w-fit rounded-xl bg-white px-3.5 py-2 font-semibold ring-1 ring-line hover:bg-soft"
            >
              {t("로그아웃", "Log out")}
            </button>
          </section>
          <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
            <h2 className="font-bold text-bad">{t("회원 탈퇴", "Delete account")}</h2>
            <DeleteAccount />
          </section>
        </div>
      ) : (
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
          <h2 className="font-bold">{t("계정", "Account")}</h2>
          {mode === "demo" ? (
            <p className="text-muted">
              {t(
                "시연 모드에는 로그인이 없습니다. 로그인·회원가입과 관심 설정은 실제 계정 저장소(Supabase)가 연결된 뒤 사용할 수 있습니다.",
                "Demo mode has no login. Login, sign-up and interest settings work once a real account store (Supabase) is connected.",
              )}
            </p>
          ) : (
            <a href="/login" className="text-accent underline">{t("로그인", "Log in")}</a>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-2xl bg-white p-5 text-sm shadow-[var(--shadow-card)]">
        <h2 className="font-bold">{t("약관·정책", "Terms and policies")}</h2>
        <LegalLinks className="flex flex-wrap gap-x-4 gap-y-1 text-accent" />
      </section>
    </div>
  );
}
