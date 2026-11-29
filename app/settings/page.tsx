"use client";
// 내 정보·설정 (2026-11-29 디자인 정리). 넓은 화면: 왼쪽 내 정보 카드(따라 내려옴) + 오른쪽 설정 묶음(계정 보안·화면 표시·서비스 정보·계정 삭제).
// 좁은 화면·비회원·시연 모드: 한 줄로. 약관·정책 링크는 모든 화면 맨 아래에 있으므로 여기에 따로 두지 않는다.
import { useEffect, useState } from "react";
import type { ServiceStatus } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { formatDateTime, LANG_LABEL } from "@/lib/client/format";
import { logout } from "@/lib/client/account";
import { useApp } from "@/components/providers/AppProvider";
import { DeleteAccount } from "@/components/brief/DeleteAccount";
import { ChangePassword } from "@/components/brief/ChangePassword";
import { MyInfo } from "@/components/brief/MyInfo";
import { rowButton, rowSelect, SETTINGS_ICONS, SettingRow, SettingsCard } from "@/components/brief/SettingsUi";

const TIMEZONES = ["Asia/Seoul", "Asia/Tokyo", "America/New_York", "Europe/London", "UTC"];

export default function SettingsPage() {
  const { lang, timezone, setPrefs, mode, signedIn, t } = useApp();
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const member = mode !== "demo" && !!signedIn;
  // 지원 언어 목록은 표시 언어로 (언어 고르기 메뉴의 항목은 각 언어 고유 이름 그대로)
  const langName = (l: "ko" | "en") => (l === "ko" ? t("한국어", "Korean") : "English");

  useEffect(() => {
    apiFetch<ServiceStatus>("/api/status").then((r) => setStatus(r.data)).catch(() => {});
  }, []);

  const serviceTiles: [string, string][] = status
    ? [
        [t("데이터", "Data"), status.mode === "demo" ? t("시연 모드", "Demo mode") : t("실제 연동", "Live")],
        [t("뉴스 분석 국가", "News countries"), status.news_countries.join(", ")],
        [t("기사·표시 언어", "Languages"), status.languages.map(langName).join(", ")],
        [t("마지막 수집", "Last collected"), status.last_ingested_at ? formatDateTime(status.last_ingested_at, timezone, lang) : t("기록 없음", "None yet")],
        [t("시장 자산", "Market instruments"), t(`${status.market_instruments}개 · 일별 종가`, `${status.market_instruments} · daily close`)],
      ]
    : [];

  return (
    <div className={`mx-auto flex flex-col gap-6 ${member ? "max-w-5xl" : "max-w-3xl"}`}>
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight">{t("내 정보·설정", "My info & settings")}</h1>
        <p className="mt-1 text-sm text-muted">
          {member
            ? t("내 계정 정보를 확인하고, 보안과 화면 표시 설정을 바꿀 수 있습니다.", "Check your account details and change security and display settings.")
            : t("화면 표시 방법을 바꿀 수 있습니다.", "Change how screens are displayed.")}
        </p>
      </header>

      <div className={member ? "grid items-start gap-6 lg:grid-cols-[22rem_1fr]" : ""}>
        {member && (
          <div className="lg:sticky lg:top-24">
            <MyInfo />
          </div>
        )}

        <div className="flex min-w-0 flex-col gap-6">
          {member && (
            <SettingsCard id="security" icon={SETTINGS_ICONS.shield} title={t("계정 보안", "Account security")}>
              {/* 임시 비밀번호 배너의 "비밀번호 바꾸기"가 /settings#change-password로 온다 (창도 바로 열림) */}
              <div id="change-password" className="scroll-mt-24">
                <ChangePassword />
              </div>
              <SettingRow title={t("로그아웃", "Log out")} desc={t("이 기기에서 로그인을 끝냅니다. 관심 설정은 그대로 남습니다.", "Ends your session on this device. Your interest settings stay as they are.")}>
                <button
                  type="button"
                  onClick={async () => {
                    // 서버 로그아웃: 이 기기 세션만 끊고 로그인 유지 표시(gb_session)도 지운다
                    await logout().catch(() => {});
                    window.location.assign(new URL("/", window.location.origin));
                  }}
                  className={rowButton}
                >
                  {t("로그아웃", "Log out")}
                </button>
              </SettingRow>
            </SettingsCard>
          )}

          <SettingsCard icon={SETTINGS_ICONS.display} title={t("화면 표시", "Display")}>
            <SettingRow htmlFor="set-lang" title={t("표시 언어", "Display language")} desc={t("화면과 기사 요약에 쓰는 언어입니다.", "Used for screens and article summaries.")}>
              <select id="set-lang" value={lang} onChange={(e) => setPrefs({ display_language: e.target.value as "ko" | "en" })} className={rowSelect}>
                {(["ko", "en"] as const).map((l) => (
                  <option key={l} value={l}>
                    {LANG_LABEL[l]}
                  </option>
                ))}
              </select>
            </SettingRow>
            <SettingRow
              htmlFor="set-tz"
              title={t("시간대", "Time zone")}
              desc={
                mode === "live" && !signedIn
                  ? t("로그인하지 않으면 시간대는 저장되지 않습니다.", "Without logging in, your time zone isn't saved.")
                  : t("뉴스·알림 시각을 이 시간대로 보여 줍니다.", "News and notification times are shown in this time zone.")
              }
            >
              <select id="set-tz" value={timezone} onChange={(e) => setPrefs({ timezone: e.target.value })} className={rowSelect}>
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </SettingRow>
            <p className="py-3 text-xs text-muted">
              {t("시스템의 ‘동작 줄이기’ 설정을 켜면 지구본 자동 회전이 기본으로 꺼집니다.", "If your system’s “Reduce motion” setting is on, the globe doesn’t auto-rotate by default.")}
              {mode === "live" && !signedIn && t(" 표시 언어는 이 브라우저에 기억됩니다.", " Your display language is remembered in this browser.")}
            </p>
          </SettingsCard>

          <SettingsCard icon={SETTINGS_ICONS.info} title={t("서비스 정보", "Service info")}>
            {!status ? (
              <div className="skeleton my-4 h-24 rounded-xl" />
            ) : (
              <dl className="grid gap-2 py-4 sm:grid-cols-2">
                {serviceTiles.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-soft px-3.5 py-2.5 sm:last:odd:col-span-2">
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="mt-0.5 text-sm font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </SettingsCard>

          {member ? (
            <SettingsCard tone="danger" icon={SETTINGS_ICONS.warn} title={t("계정 삭제", "Delete account")}>
              <DeleteAccount />
            </SettingsCard>
          ) : (
            <SettingsCard icon={SETTINGS_ICONS.shield} title={t("계정", "Account")}>
              <SettingRow
                title={mode === "demo" ? t("시연 모드에는 로그인이 없습니다", "Demo mode has no login") : t("로그인하지 않았습니다", "You're not logged in")}
                desc={
                  mode === "demo"
                    ? t(
                        "로그인·회원가입과 관심 설정은 실제 계정 저장소(Supabase)가 연결된 뒤 사용할 수 있습니다.",
                        "Login, sign-up and interest settings work once a real account store (Supabase) is connected.",
                      )
                    : t("로그인하면 내 정보와 보안 설정을 볼 수 있습니다.", "Log in to see your details and security settings.")
                }
              >
                {mode !== "demo" && (
                  <a href="/login" className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent/90">
                    {t("로그인", "Log in")}
                  </a>
                )}
              </SettingRow>
            </SettingsCard>
          )}
        </div>
      </div>
    </div>
  );
}
