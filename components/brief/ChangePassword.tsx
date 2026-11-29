"use client";
// 설정 → 비밀번호 변경 (2026-11-26). 현재 비밀번호를 한 번 더 확인하고 새 비밀번호로 바꾼다.
// 관리자가 재설정해 준 임시 비밀번호를 본인이 바꾸는 데도 쓴다. 새 비밀번호 규칙은 가입과 같다(서버도 다시 확인).
// 2026-11-29: 설정 화면에는 한 줄(이름·설명·버튼)만 두고, 누르면 창(dialog)에서 현재·신규·확인 세 칸을 입력한다.
// 임시 비밀번호 배너의 "비밀번호 바꾸기"(/settings#change-password)로 오면 창을 바로 연다.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { changePassword, toast, useAccount } from "@/lib/client/account";
import { checkPassword } from "@/lib/auth/rules";
import { useApp } from "@/components/providers/AppProvider";
import { rowButton, SettingRow, SettingsDialog } from "./SettingsUi";

const input = "h-11 w-full rounded-xl bg-soft px-3.5 text-sm text-ink ring-1 ring-line outline-none transition focus:bg-white focus:ring-2 focus:ring-accent";
const EMPTY = { current: "", next: "", confirm: "" };
/** 한 줄: 넓은 화면은 이름표 왼쪽·칸 오른쪽(2026-11-29 요청), 좁은 화면은 위아래 */
const row = "grid gap-1.5 sm:grid-cols-[7.5rem_1fr] sm:items-center sm:gap-4";
const labelCls = "text-sm font-bold";

export function ChangePassword() {
  const { t, lang, errorText } = useApp();
  const acc = useAccount();
  const dialog = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const open = () => {
    setF(EMPTY);
    setError(null);
    setDone(false);
    if (!dialog.current?.open) dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();

  // 배너에서 /settings#change-password로 오면 바로 연다
  useEffect(() => {
    const d = dialog.current;
    if (window.location.hash === "#change-password" && d && !d.open) d.showModal();
  }, []);

  const mismatch = f.confirm !== "" && f.next !== f.confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.current) return setError(t("현재 비밀번호를 입력해 주세요.", "Enter your current password."));
    const bad = checkPassword(f.next, acc.user?.username ?? "", lang);
    if (bad) return setError(bad);
    if (f.next === f.current) return setError(t("신규 비밀번호가 현재 비밀번호와 같습니다.", "The new password is the same as the current one."));
    if (f.next !== f.confirm) return setError(t("신규 비밀번호와 확인이 서로 다릅니다.", "The new passwords don't match."));
    setBusy(true);
    setError(null);
    try {
      const { signedIn } = await changePassword(f.current, f.next);
      setF(EMPTY);
      if (!signedIn) {
        // 비밀번호는 바뀌었지만 이 기기는 다시 로그인해야 한다 (성공으로만 보이지 않게 — 2026-11-29 리뷰)
        toast(t("비밀번호를 바꿨습니다. 새 비밀번호로 다시 로그인해 주세요.", "Password changed. Please log in again with the new password."));
        window.location.assign(new URL("/login", window.location.origin));
        return;
      }
      close();
      setDone(true);
      toast(t("비밀번호를 바꿨습니다", "Password changed"));
    } catch (err) {
      setError(errorText(err, "비밀번호를 바꾸지 못했습니다.", "Couldn't change the password."));
    }
    setBusy(false);
  };

  return (
    <>
      <SettingRow
        title={t("비밀번호", "Password")}
        desc={
          done ? (
            <span role="status" className="font-semibold text-accent">
              {t("비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 쓰세요.", "Password changed. Use the new password from your next login.")}
            </span>
          ) : acc.user?.tempPassword ? (
            <span className="font-semibold text-warn">{t("관리자가 정해 준 임시 비밀번호를 쓰고 있습니다. 지금 바꿔 주세요.", "You're using a temporary password set by the admin. Please change it now.")}</span>
          ) : (
            t("현재 비밀번호를 확인한 뒤 새 비밀번호로 바꿉니다. 다른 기기의 로그인은 끊깁니다.", "Confirm your current password, then set a new one. You'll be logged out on other devices.")
          )
        }
      >
        <button type="button" onClick={open} aria-haspopup="dialog" className={acc.user?.tempPassword ? "rounded-xl bg-warn px-4 py-2 text-sm font-bold text-white hover:bg-warn/90" : rowButton}>
          {t("비밀번호 변경", "Change password")}
        </button>
      </SettingRow>

      <SettingsDialog
        dialogRef={dialog}
        titleId="cp-title"
        busy={busy}
        onClosed={() => {
          setF(EMPTY);
          setError(null);
        }}
      >
        <form onSubmit={submit} className="flex flex-col gap-4 p-6" noValidate>
          <div>
            <h2 id="cp-title" className="text-lg font-extrabold">
              {t("비밀번호 변경", "Change password")}
            </h2>
            <p className="mt-1 text-xs text-muted">{t("8~64자, 영문과 숫자를 모두 넣고 아이디는 넣지 마세요.", "8–64 characters with both letters and numbers, not containing your ID.")}</p>
          </div>
          <div className={row}>
            <label htmlFor="cp-current" className={labelCls}>
              {t("현재 비밀번호", "Current password")}
            </label>
            <input id="cp-current" type="password" autoComplete="current-password" autoFocus value={f.current} onChange={set("current")} className={input} />
          </div>
          <div className={row}>
            <label htmlFor="cp-next" className={labelCls}>
              {t("신규 비밀번호", "New password")}
            </label>
            <input id="cp-next" type="password" autoComplete="new-password" maxLength={64} value={f.next} onChange={set("next")} className={input} />
          </div>
          <div className={row}>
            <label htmlFor="cp-confirm" className={labelCls}>
              {t("비밀번호 확인", "Confirm password")}
            </label>
            <input
              id="cp-confirm"
              type="password"
              autoComplete="new-password"
              maxLength={64}
              value={f.confirm}
              onChange={set("confirm")}
              aria-invalid={mismatch}
              aria-describedby="cp-confirm-msg"
              className={`${input} aria-[invalid=true]:ring-bad`}
            />
            {mismatch && (
              <span id="cp-confirm-msg" className="text-xs font-semibold text-bad sm:col-start-2">
                {t("신규 비밀번호와 다릅니다.", "Doesn't match the new password.")}
              </span>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={close} disabled={busy} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold ring-1 ring-line hover:bg-soft disabled:opacity-50">
              {t("취소", "Cancel")}
            </button>
            <button disabled={busy || !f.current || !f.next || !f.confirm} className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent/90 disabled:opacity-50">
              {busy ? t("바꾸는 중…", "Changing…") : t("변경하기", "Change")}
            </button>
          </div>
        </form>
      </SettingsDialog>
    </>
  );
}
