"use client";
// 로그인 · 회원가입 화면 (Supabase 이메일 계정). 시연 모드에는 로그인이 없다.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAccount } from "@/lib/client/account";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { useApp } from "../providers/AppProvider";

/** 로그인 후 돌아갈 곳. 이 사이트 안의 경로만 허용 (외부 주소로 보내는 공격 방지) */
function useNext() {
  const n = useSearchParams().get("next") ?? "/";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

const input =
  "h-11 w-full rounded-xl bg-soft px-3.5 text-sm text-ink ring-1 ring-line outline-none transition placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-accent";

function Field({ label, hint, children, id }: { label: string; hint?: string; children: ReactNode; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Shell({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-4 max-w-md rounded-3xl bg-white p-6 shadow-card sm:p-8">
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{sub}</p>
      {children}
    </section>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const app = useApp();
  const acc = useAccount();
  const next = useNext();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const signUp = mode === "signup";

  if (app.mode === "demo")
    return (
      <Shell title="시연 모드에는 로그인이 없습니다" sub="관심 국가·관심 종목·알림 대상은 이 브라우저에만 저장됩니다.">
        <p className="mt-4 text-sm text-ink-2">실제 계정 기능은 DATA_MODE=live와 Supabase 설정이 필요합니다.</p>
        <Link href="/" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
          탐색으로 가기
        </Link>
      </Shell>
    );

  if (acc.user && !busy)
    return (
      <Shell title="이미 로그인했습니다" sub={`${acc.user.label} 계정으로 로그인한 상태입니다.`}>
        <Link href="/" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
          탐색으로 가기
        </Link>
      </Shell>
    );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = getSupabaseBrowserClient();
    const { data, error } = signUp
      ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback` } })
      : await sb.auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      return setMsg({ kind: "error", text: error.message });
    }
    if (signUp && !data.session) {
      setBusy(false);
      return setMsg({ kind: "info", text: "확인 메일을 보냈습니다. 메일의 링크로 가입을 완료하세요." });
    }
    // 새 세션을 앱 전체가 다시 읽도록 전체 새로고침
    window.location.assign(new URL(next, window.location.origin));
  };

  return (
    <Shell title={signUp ? "회원가입" : "로그인"} sub="관심 국가·관심 종목과 뉴스 알림 대상을 계정에 저장합니다.">
      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="이메일" id="auth-email">
          <input id="auth-email" type="email" required autoComplete="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="비밀번호" id="auth-password" hint={signUp ? "8자 이상" : undefined}>
          <input
            id="auth-password"
            type="password"
            required
            minLength={8}
            autoComplete={signUp ? "new-password" : "current-password"}
            className={input}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {msg && (
          <p role={msg.kind === "error" ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm font-semibold ${msg.kind === "error" ? "bg-bad-soft text-bad" : "bg-accent-soft text-accent"}`}>
            {msg.text}
          </p>
        )}
        <button disabled={busy || !email || password.length < 8} className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-accent/90 disabled:opacity-50">
          {busy ? "처리 중…" : signUp ? "가입하기" : "로그인"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">
        {signUp ? "이미 계정이 있나요? " : "계정이 없나요? "}
        <Link href={`${signUp ? "/login" : "/signup"}${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-bold text-accent">
          {signUp ? "로그인" : "회원가입"}
        </Link>
      </p>
    </Shell>
  );
}
