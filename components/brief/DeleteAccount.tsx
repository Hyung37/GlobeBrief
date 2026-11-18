"use client";
// 회원 탈퇴 (개인정보 삭제 요구권). 현재 비밀번호로 한 번 더 확인하고, 계정과 모든 개인 기록을 바로 지운다.
import { useState, type FormEvent } from "react";
import { deleteAccount } from "@/lib/client/account";
import { ApiClientError } from "@/lib/client/api";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError("현재 비밀번호를 입력해 주세요.");
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(password);
      window.location.assign(new URL("/", window.location.origin));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "탈퇴하지 못했습니다.");
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="w-fit text-xs text-muted underline hover:text-bad">
        회원 탈퇴
      </button>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-xl bg-bad-soft/60 p-4 ring-1 ring-bad/20">
      <p className="font-bold text-bad">회원 탈퇴</p>
      <p className="text-xs leading-relaxed text-ink-2">
        계정, 가입 정보(아이디·생년월일·성별), 관심 국가·종목·대상, 관심 피드, 알림, 표시 설정이 <b>즉시 삭제</b>되며 되돌릴 수 없습니다.
      </p>
      <label htmlFor="del-password" className="text-xs font-bold">
        현재 비밀번호
      </label>
      <input
        id="del-password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="h-10 rounded-lg bg-white px-3 text-sm ring-1 ring-line outline-none focus:ring-2 focus:ring-bad"
      />
      {error && (
        <p role="alert" className="text-xs font-semibold text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-lg bg-bad px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
          {busy ? "삭제 중…" : "탈퇴하고 모두 삭제"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold ring-1 ring-line">
          취소
        </button>
      </div>
    </form>
  );
}
