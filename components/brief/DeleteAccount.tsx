"use client";
// 회원 탈퇴 (개인정보 삭제 요구권). 현재 비밀번호로 한 번 더 확인하고, 계정과 모든 개인 기록을 바로 지운다.
// 2026-11-29 디자인 정리: 설정에는 한 줄만, 누르면 확인 창(비밀번호 변경 창과 같은 모양).
import { useRef, useState, type FormEvent } from "react";
import { deleteAccount } from "@/lib/client/account";
import { useApp } from "@/components/providers/AppProvider";
import { SettingRow, SettingsDialog } from "./SettingsUi";

export function DeleteAccount() {
  const { t, lang, errorText } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setPassword("");
    setError(null);
    if (!dialog.current?.open) dialog.current?.showModal();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError(t("현재 비밀번호를 입력해 주세요.", "Enter your current password."));
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      window.location.assign(new URL("/", window.location.origin));
    } catch (err) {
      setError(errorText(err, "탈퇴하지 못했습니다.", "Couldn't delete the account."));
      setBusy(false);
    }
  };

  return (
    <>
      <SettingRow title={t("회원 탈퇴", "Delete account")} desc={t("계정과 모든 개인 기록을 지웁니다. 되돌릴 수 없습니다.", "Deletes your account and all personal records. This can't be undone.")}>
        <button type="button" onClick={open} aria-haspopup="dialog" className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-bad ring-1 ring-bad/40 transition hover:bg-bad-soft">
          {t("회원 탈퇴", "Delete account")}
        </button>
      </SettingRow>

      <SettingsDialog dialogRef={dialog} titleId="del-title" busy={busy} onClosed={() => setPassword("")}>
        <form onSubmit={submit} className="flex flex-col gap-4 p-6" noValidate>
          <h2 id="del-title" className="text-lg font-extrabold text-bad">
            {t("회원 탈퇴", "Delete account")}
          </h2>
          <p className="rounded-xl bg-bad-soft/70 px-4 py-3 text-sm leading-relaxed text-ink-2">
            {lang === "en" ? (
              <>
                Your account, sign-up details (ID, name, student ID, school email, date of birth, gender), followed countries, stocks and topics, interest feed, notifications and display settings are{" "}
                <b>deleted immediately</b>. This can&apos;t be undone.
              </>
            ) : (
              <>
                계정, 가입 정보(아이디·이름·학번·학교 이메일·생년월일·성별), 관심 국가·종목·대상, 관심 피드, 알림, 표시 설정이 <b>즉시 삭제</b>되며 되돌릴 수 없습니다.
              </>
            )}
          </p>
          <div className="grid gap-1.5 sm:grid-cols-[7.5rem_1fr] sm:items-center sm:gap-4">
            <label htmlFor="del-password" className="text-sm font-bold">
              {t("현재 비밀번호", "Current password")}
            </label>
            <input
              id="del-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-xl bg-soft px-3.5 text-sm ring-1 ring-line outline-none transition focus:bg-white focus:ring-2 focus:ring-bad"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => dialog.current?.close()} disabled={busy} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold ring-1 ring-line hover:bg-soft disabled:opacity-50">
              {t("취소", "Cancel")}
            </button>
            <button disabled={busy || !password} className="rounded-xl bg-bad px-4 py-2 text-sm font-bold text-white hover:bg-bad/90 disabled:opacity-50">
              {busy ? t("삭제 중…", "Deleting…") : t("탈퇴하고 모두 삭제", "Delete account and all data")}
            </button>
          </div>
        </form>
      </SettingsDialog>
    </>
  );
}
