"use client";
// 설정 → 비밀번호 변경 (2026-11-26). 현재 비밀번호를 한 번 더 확인하고 새 비밀번호로 바꾼다.
// 관리자가 재설정해 준 임시 비밀번호를 본인이 바꾸는 데도 쓴다. 새 비밀번호 규칙은 가입과 같다(서버도 다시 확인).
import { useState, type FormEvent } from "react";
import { changePassword, toast, useAccount } from "@/lib/client/account";
import { checkPassword } from "@/lib/auth/rules";
import { useApp } from "@/components/providers/AppProvider";

const input = "h-10 w-full rounded-lg bg-white px-3 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-accent";

export function ChangePassword() {
  const { t, lang, errorText } = useApp();
  const acc = useAccount();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    setDone(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.current) return setError(t("현재 비밀번호를 입력해 주세요.", "Enter your current password."));
    const bad = checkPassword(f.next, acc.user?.username ?? "", lang);
    if (bad) return setError(bad);
    if (f.next === f.current) return setError(t("새 비밀번호가 현재 비밀번호와 같습니다.", "The new password is the same as the current one."));
    if (f.next !== f.confirm) return setError(t("새 비밀번호가 서로 다릅니다.", "The new passwords don't match."));
    setBusy(true);
    setError(null);
    try {
      const { signedIn } = await changePassword(f.current, f.next);
      setF({ current: "", next: "", confirm: "" });
      if (!signedIn) {
        // 비밀번호는 바뀌었지만 이 기기는 다시 로그인해야 한다 (성공으로만 보이지 않게 — 2026-11-29 리뷰)
        toast(t("비밀번호를 바꿨습니다. 새 비밀번호로 다시 로그인해 주세요.", "Password changed. Please log in again with the new password."));
        window.location.assign(new URL("/login", window.location.origin));
        return;
      }
      setDone(true);
      toast(t("비밀번호를 바꿨습니다", "Password changed"));
    } catch (err) {
      setError(errorText(err, "비밀번호를 바꾸지 못했습니다.", "Couldn't change the password."));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs font-bold">
          {t("현재 비밀번호", "Current password")}
          <input type="password" autoComplete="current-password" value={f.current} onChange={set("current")} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold">
          {t("새 비밀번호", "New password")}
          <input type="password" autoComplete="new-password" maxLength={64} value={f.next} onChange={set("next")} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold">
          {t("새 비밀번호 확인", "Confirm new password")}
          <input type="password" autoComplete="new-password" maxLength={64} value={f.confirm} onChange={set("confirm")} className={input} />
        </label>
      </div>
      <p className="text-xs text-muted">{t("8~64자, 영문과 숫자를 모두 넣고 아이디는 넣지 마세요.", "8–64 characters with both letters and numbers, not containing your ID.")}</p>
      {error && (
        <p role="alert" className="text-xs font-semibold text-bad">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-xs font-semibold text-accent">
          {t("비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 쓰세요.", "Password changed. Use the new password from your next login.")}
        </p>
      )}
      <button disabled={busy} className="w-fit rounded-xl bg-accent px-3.5 py-2 text-sm font-bold text-white hover:bg-accent/90 disabled:opacity-50">
        {busy ? t("바꾸는 중…", "Changing…") : t("비밀번호 변경", "Change password")}
      </button>
    </form>
  );
}
