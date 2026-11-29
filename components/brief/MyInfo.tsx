"use client";
// 내 정보 카드 (2026-11-29): 프로필(이니셜·이름·아이디·계정 종류) + 아이디·이름·학번·학교 이메일·(선택 동의 시) 생년월일·성별·가입일.
// (최근 로그인은 넣지 않는다 — Supabase는 마지막 로그인 하나만 덮어써 대부분 방금 내 로그인이라 쓸모가 없었다, 2026-11-29 결정)
// 학번·이메일은 처음엔 일부를 가린다(수업 발표·화면 공유 중에도 그대로 드러나지 않게) — "보기"를 누르면 전부, 새로 고치면 다시 가림.
// 이름·학번·이메일은 가입 승인 근거라 사용자가 고칠 수 없다 → 틀렸으면 문의 안내.
import { useState, type ReactNode } from "react";
import { genderLabel } from "@/lib/auth/rules";
import { useAccount } from "@/lib/client/account";
import { localeOf } from "@/lib/i18n";
import { operatorInfo } from "@/lib/legal/policy";
import { maskEmail, maskStudentId } from "@/lib/privacy-mask";
import { useApp } from "@/components/providers/AppProvider";
import { SETTINGS_ICONS, SettingsIcon } from "./SettingsUi";

export function MyInfo() {
  const acc = useAccount();
  const { t, lang, timezone } = useApp();
  const [shown, setShown] = useState(false);

  const u = acc.user;
  if (!u) return null;
  const empty = <span className="font-normal text-muted">{t("없음", "None")}</span>;
  const hidden = (v: string | null, mask: (s: string) => string) => (v ? <span className="tracking-wide">{shown ? v : mask(v)}</span> : empty);
  const contact = operatorInfo().contact;
  const joined = u.joinedAt ? new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "long", timeZone: timezone }).format(new Date(u.joinedAt)) : null;

  const rows: [string, ReactNode][] = [
    [t("아이디", "ID"), u.username],
    [t("이름", "Name"), u.fullName ?? empty],
    [t("학번", "Student ID"), hidden(u.studentId, maskStudentId)],
    [t("학교 이메일", "School email"), hidden(u.schoolEmail, maskEmail)],
  ];
  if (u.birthDate) rows.push([t("생년월일", "Date of birth"), `${u.birthDate}${u.age != null ? t(` (만 ${u.age}세)`, ` (age ${u.age})`) : ""}`]);
  if (u.gender) rows.push([t("성별", "Gender"), genderLabel(u.gender, lang)]);
  if (joined) rows.push([t("가입일", "Joined"), joined]);

  return (
    <section aria-labelledby="my-info-title" className="overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-4 bg-linear-to-br from-accent-soft to-white px-5 pt-6 pb-5">
        <span aria-hidden className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-accent text-2xl font-extrabold text-white ring-4 ring-white">
          {(u.fullName ?? u.username)[0].toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-extrabold">{u.fullName ?? u.username}</p>
          <p className="truncate text-sm text-muted">@{u.username}</p>
          <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${u.role === "admin" ? "bg-accent-2-soft text-accent-2" : "bg-white text-accent ring-1 ring-accent/30"}`}>
            {u.role === "admin" ? t("관리자", "Admin") : t("회원", "Member")}
          </span>
        </div>
      </div>

      <div className="px-5 pb-5">
        <div className="flex items-center justify-between gap-2 pt-4">
          <h2 id="my-info-title" className="text-sm font-bold">
            {t("내 정보", "My info")}
          </h2>
          {(u.studentId || u.schoolEmail) && (
            <button
              type="button"
              aria-pressed={shown}
              onClick={() => setShown((v) => !v)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-muted transition hover:bg-soft hover:text-ink"
            >
              <SettingsIcon d={shown ? SETTINGS_ICONS.eyeOff : SETTINGS_ICONS.eye} className="h-4 w-4" />
              {shown ? t("학번·이메일 가리기", "Hide ID and email") : t("학번·이메일 보기", "Show ID and email")}
            </button>
          )}
        </div>
        <dl className="mt-1 divide-y divide-line/70">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-xs text-muted">{k}</dt>
              <dd className="min-w-0 break-all text-right text-sm font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 rounded-xl bg-soft px-3 py-2.5 text-xs leading-relaxed text-muted">
          {contact
            ? t(`이름·학번·학교 이메일은 직접 바꿀 수 없습니다. 틀렸다면 ${contact}로 알려 주세요.`, `Name, student ID and school email can't be changed here. If they're wrong, contact ${contact}.`)
            : t("이름·학번·학교 이메일은 직접 바꿀 수 없습니다. 틀렸다면 수업 담당자에게 알려 주세요.", "Name, student ID and school email can't be changed here. If they're wrong, tell the course staff.")}
        </p>
      </div>
    </section>
  );
}
