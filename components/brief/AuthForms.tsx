"use client";
// 로그인 · 회원가입 화면 (Supabase Auth. 아이디·비밀번호·생년월일·성별). 시연 모드에는 로그인이 없다.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { login, signup, toast, useAccount } from "@/lib/client/account";
import { ApiClientError } from "@/lib/client/api";
import { ageOn, checkBirthDate, checkPassword, checkUsername, GENDERS, kstDate, PASSWORD_HINT, USERNAME_HINT, type Gender } from "@/lib/auth/rules";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";

/** 로그인 후 돌아갈 곳. 이 사이트 안의 경로만 허용 (외부 주소로 보내는 공격 방지) */
function useNext() {
  const sp = useSearchParams();
  const n = sp.get("next") ?? "/";
  return n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/";
}

const input =
  "h-11 w-full rounded-xl bg-soft px-3.5 text-sm text-ink ring-1 ring-line outline-none transition placeholder:text-muted focus:bg-white focus:ring-2 focus:ring-accent aria-[invalid=true]:ring-bad";

function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string | null; children: ReactNode; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="mt-1 text-xs font-semibold text-bad">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-msg`} className="mt-1 text-xs text-muted">
            {hint}
          </p>
        )
      )}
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

/** 시연 모드: Supabase가 연결되지 않아 계정을 만들 수 없다. 양식은 보여주되 제출은 막는다 */
const DEMO = PUBLIC_DATA_MODE === "demo";
function DemoNotice() {
  return (
    <p role="note" className="mt-4 rounded-xl bg-accent-soft px-4 py-3 text-sm text-demo">
      시연 모드에는 로그인이 없습니다. 로그인·회원가입과 관심 설정은 실제 계정 저장소(Supabase)가 연결된 상태(DATA_MODE=live)에서 사용할 수 있습니다.
    </p>
  );
}

function AlreadyIn() {
  const acc = useAccount();
  return (
    <Shell title="이미 로그인했습니다" sub={`${acc.user?.username} 계정으로 로그인한 상태입니다.`}>
      <Link href="/" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
        탐색으로 가기
      </Link>
    </Shell>
  );
}

export function LoginForm() {
  const acc = useAccount();
  const router = useRouter();
  const next = useNext();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (acc.user && !busy) return <AlreadyIn />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      toast("로그인했습니다");
      router.replace(next);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "로그인하지 못했습니다.");
      setBusy(false);
    }
  };

  return (
    <Shell title="로그인" sub="관심 국가·관심 종목과 뉴스 알림 대상을 계정에 저장합니다.">
      {DEMO && <DemoNotice />}
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="아이디" id="login-username">
          <input id="login-username" className={input} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
        </Field>
        <Field label="비밀번호" id="login-password">
          <input id="login-password" className={input} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && (
          <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {error}
          </p>
        )}
        <button disabled={DEMO || busy || !username || !password} className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-accent/90 disabled:opacity-50">
          {busy ? "로그인 중…" : "로그인"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">
        계정이 없나요?{" "}
        <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-bold text-accent">
          회원가입
        </Link>
      </p>
    </Shell>
  );
}

export function SignupForm() {
  const acc = useAccount();
  const router = useRouter();
  const next = useNext();
  const [f, setF] = useState({ username: "", password: "", confirm: "", birthDate: "", gender: "" as Gender | "" });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = kstDate();

  const errors = useMemo(
    () => ({
      username: checkUsername(f.username.trim().toLowerCase()),
      password: checkPassword(f.password, f.username.trim()),
      confirm: f.confirm !== f.password ? "비밀번호가 서로 다릅니다." : null,
      birthDate: checkBirthDate(f.birthDate, today),
      gender: f.gender ? null : "성별을 선택해 주세요.",
    }),
    [f, today],
  );
  const age = f.birthDate && !errors.birthDate ? ageOn(f.birthDate, today) : null;
  const show = (k: keyof typeof errors) => (touched[k] ? errors[k] : null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));

  if (acc.user && !busy) return <AlreadyIn />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ username: true, password: true, confirm: true, birthDate: true, gender: true });
    if (Object.values(errors).some(Boolean)) return;
    setBusy(true);
    setServerError(null);
    try {
      await signup({ username: f.username.trim().toLowerCase(), password: f.password, birthDate: f.birthDate, gender: f.gender as Gender });
      toast(`가입을 환영합니다, ${f.username.trim().toLowerCase()}님`);
      router.replace(next);
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : "가입하지 못했습니다.");
      setBusy(false);
    }
  };

  return (
    <Shell title="회원가입" sub="아이디·비밀번호·생년월일·성별만 입력하면 됩니다.">
      {DEMO && <DemoNotice />}
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <Field label="아이디" id="su-username" hint={USERNAME_HINT} error={show("username")}>
          <input
            id="su-username"
            className={input}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={20}
            value={f.username}
            onChange={set("username")}
            onBlur={blur("username")}
            aria-invalid={!!show("username")}
            aria-describedby="su-username-msg"
          />
        </Field>
        <Field label="비밀번호" id="su-password" hint={PASSWORD_HINT} error={show("password")}>
          <input id="su-password" className={input} type="password" autoComplete="new-password" maxLength={64} value={f.password} onChange={set("password")} onBlur={blur("password")} aria-invalid={!!show("password")} aria-describedby="su-password-msg" />
        </Field>
        <Field label="비밀번호 확인" id="su-confirm" error={show("confirm")}>
          <input id="su-confirm" className={input} type="password" autoComplete="new-password" maxLength={64} value={f.confirm} onChange={set("confirm")} onBlur={blur("confirm")} aria-invalid={!!show("confirm")} aria-describedby="su-confirm-msg" />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="생년월일" id="su-birth" error={show("birthDate")}>
            <input id="su-birth" className={input} type="date" min="1900-01-01" max={today} value={f.birthDate} onChange={set("birthDate")} onBlur={blur("birthDate")} aria-invalid={!!show("birthDate")} aria-describedby="su-birth-msg" />
          </Field>
          <Field label="나이" id="su-age">
            <output id="su-age" className="flex h-11 min-w-24 items-center justify-center rounded-xl bg-accent-soft px-3 text-sm font-bold text-accent" aria-live="polite">
              {age == null ? "자동 계산" : `만 ${age}세`}
            </output>
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-bold">성별</legend>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(GENDERS) as Gender[]).map((g) => (
              <label
                key={g}
                className={`flex h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-semibold ring-1 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                  f.gender === g ? "bg-accent-soft text-accent ring-accent" : "bg-soft text-ink-2 ring-line hover:bg-white"
                }`}
              >
                <input type="radio" name="gender" value={g} checked={f.gender === g} onChange={set("gender")} onBlur={blur("gender")} className="sr-only" />
                {GENDERS[g]}
              </label>
            ))}
          </div>
          {show("gender") && <p className="mt-1 text-xs font-semibold text-bad">{show("gender")}</p>}
        </fieldset>
        {serverError && (
          <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {serverError}
          </p>
        )}
        <button disabled={DEMO || busy} className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-accent/90 disabled:opacity-50">
          {busy ? "가입 중…" : "가입하기"}
        </button>
        <p className="text-center text-xs leading-relaxed text-muted">비밀번호는 Supabase Auth가 암호화해 보관하며, 이 서비스는 원문을 저장하지 않습니다.</p>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        이미 계정이 있나요?{" "}
        <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-bold text-accent">
          로그인
        </Link>
      </p>
    </Shell>
  );
}
