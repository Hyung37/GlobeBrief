"use client";
import { useState } from "react";
import { useApp } from "@/components/providers/AppProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { StateBox } from "@/components/shared/ui";

export default function LoginPage() {
  const { mode } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "pending"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (mode === "demo")
    return (
      <div className="mx-auto max-w-md">
        <StateBox kind="unsupported" title="예시 데이터 모드에는 로그인이 없습니다">
          관심 목록·알림은 이 브라우저에만 저장됩니다. 실제 계정 기능은 DATA_MODE=live와 Supabase 설정이 필요합니다.
        </StateBox>
      </div>
    );

  const submit = async (signUp: boolean) => {
    setBusy(true);
    setMsg(null);
    const sb = getSupabaseBrowserClient();
    const { data, error } = signUp
      ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback` } })
      : await sb.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setMsg({ kind: "error", text: error.message });
    if (signUp && !data.session) return setMsg({ kind: "pending", text: "확인 메일을 보냈습니다. 메일의 링크로 가입을 완료하세요." });
    // Full reload so the app shell re-reads the new session.
    window.location.assign(new URL("/feed", window.location.origin));
  };

  return (
    <div className="mx-auto mt-6 flex max-w-sm flex-col gap-3 rounded-2xl bg-white p-6 shadow-[var(--shadow-card)]">
      <h1 className="text-2xl font-extrabold tracking-tight">로그인</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
        className="flex flex-col gap-2"
      >
        <label className="text-sm">
          이메일
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3" />
        </label>
        <label className="text-sm">
          비밀번호
          <input type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3" />
        </label>
        <button disabled={busy} className="h-11 rounded-xl bg-accent font-bold text-white disabled:opacity-50">로그인</button>
        <button type="button" disabled={busy} onClick={() => submit(true)} className="h-11 rounded-xl bg-white text-sm font-semibold ring-1 ring-line">
          새 계정 만들기
        </button>
      </form>
      {msg && <StateBox kind={msg.kind} title={msg.text} />}
    </div>
  );
}
