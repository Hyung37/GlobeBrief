"use client";
// 로그인 · 회원가입 · 아이디·비밀번호 찾기 화면 (Supabase Auth). 가입: 아이디·비밀번호·학교 이메일·이름·학번 + 필수 동의 → 관리자 승인 후 로그인.
// 생년월일·성별은 선택 동의 시에만. 시연 모드에는 로그인이 없다.
// 찾기(2026-12-01 변경): 관리자 이메일(ADMIN_EMAIL)로 직접 연락하는 안내만 — 관리자가 확인 후 비밀번호를 초기화하고 아이디·임시 비밀번호를 알려 준다.
// (예전: 요청 양식 → DB 저장 → 관리자 화면. 이메일은 글자로만 보여 주고 메일 쓰기 링크는 만들지 않는다)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { login, signup, toast, useAccount } from "@/lib/client/account";
import {
  ageOn,
  checkBirthDate,
  checkFullName,
  checkPassword,
  checkSchoolEmail,
  checkStudentId,
  checkUsername,
  genderLabel,
  GENDERS,
  kstDate,
  MIN_SIGNUP_AGE,
  parseSchoolDomains,
  requiredConsents,
  signupClosedMessage,
  signupHints,
  type Gender,
} from "@/lib/auth/rules";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { ApiClientError } from "@/lib/client/api";
import { ADMIN_EMAIL, operatorInfo } from "@/lib/legal/policy";
import { accountHelpTemplate } from "@/lib/account-help";
import { LOGIN_MAX_FAILURES } from "@/lib/auth/member";
import { useApp } from "@/components/providers/AppProvider";

/** 로그인 후에는 누구든 항상 메인 화면 (2026-11-28 결정 — 마지막 화면으로 돌아가지 않는다. 관리자 화면에서 로그아웃한 뒤
 *  다른 계정으로 로그인하면 "관리자만 쓸 수 있는 화면"이 나오던 문제도 함께 없어진다) */
const AFTER_LOGIN = "/";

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

/** 가입을 받는 학교 이메일 도메인 (NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS — 서버도 같은 값으로 다시 확인) */
const SCHOOL_DOMAINS = parseSchoolDomains(process.env.NEXT_PUBLIC_SCHOOL_EMAIL_DOMAINS);

/** 시연 모드: Supabase가 연결되지 않아 계정을 만들 수 없다. 양식은 보여주되 제출은 막는다 */
const DEMO = PUBLIC_DATA_MODE === "demo";
function DemoNotice() {
  const { t } = useApp();
  return (
    <p role="note" id="demo-preview" className="mt-4 rounded-xl bg-accent-soft px-4 py-3 text-sm text-demo">
      <b className="mb-1 block">{t("양식 미리보기", "Form preview")}</b>
      {t(
        "시연 모드에는 로그인이 없습니다. 로그인·회원가입과 관심 설정은 실제 계정 저장소(Supabase)가 연결된 상태(DATA_MODE=live)에서 사용할 수 있습니다.",
        "Demo mode has no login. Login, sign-up and interest settings work once a real account store (Supabase) is connected (DATA_MODE=live).",
      )}
    </p>
  );
}

/**
 * 승인 대기 안내 (가입 신청 직후·승인 전 로그인 시도). 인증 메일·알림이 없으므로 "언제 다시 로그인하면 되는지"와 문의처를 알려 준다.
 * 아이디만으로 상태를 조회하는 기능은 두지 않는다 — 다른 사람의 가입 여부가 드러나지 않게 (비밀번호가 맞을 때만 대기 여부를 알려 줌).
 */
function PendingApproval({ where }: { where: "signup" | "login" }) {
  const { t } = useApp();
  const contact = operatorInfo().contact;
  const steps: { state: "done" | "now" | "next"; title: string; body: string }[] = [
    { state: "done", title: t("가입 신청 완료", "Sign-up request sent"), body: t("신청 정보가 저장되었습니다.", "Your request has been saved.") },
    {
      state: "now",
      title: t("관리자 확인 중", "Waiting for an admin"),
      body: t("관리자가 이름·학번을 수강생 명단과 확인한 뒤 승인합니다.", "An admin checks your name and student ID against the class list, then approves you."),
    },
    {
      state: "next",
      title: t("승인 후 로그인", "Log in after approval"),
      body: t(
        "승인되면 같은 아이디·비밀번호로 로그인하면 됩니다. 승인 알림(메일)은 따로 가지 않습니다.",
        "Once approved, log in with the same ID and password. No approval email is sent.",
      ),
    },
  ];
  return (
    <section role="status" aria-label={t("승인 대기 안내", "Approval status")} className="mt-5 rounded-2xl bg-accent-soft/70 p-4 ring-1 ring-accent/20">
      <p className="text-sm font-extrabold text-accent">
        {where === "login" ? t("아직 관리자 승인 전입니다", "Your account isn't approved yet") : t("승인을 기다리고 있습니다", "Waiting for approval")}
      </p>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <span
              aria-hidden
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                s.state === "done" ? "bg-accent text-white" : s.state === "now" ? "bg-white text-accent ring-2 ring-accent" : "bg-white text-muted ring-1 ring-line"
              }`}
            >
              {s.state === "done" ? "✓" : i + 1}
            </span>
            <span className="text-sm">
              <b className={s.state === "next" ? "text-ink-2" : "text-ink"}>
                {s.title}
                {s.state === "now" && <span className="sr-only">{t(" (현재 단계)", " (current step)")}</span>}
              </b>
              <span className="block text-xs leading-relaxed text-ink-2">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 border-t border-accent/15 pt-3 text-xs leading-relaxed text-ink-2">
        {contact
          ? t(`오래 승인되지 않거나 신청을 철회하려면 ${contact}로 문의해 주세요.`, `If approval takes long or you want to withdraw your request, contact ${contact}.`)
          : t("오래 승인되지 않거나 신청을 철회하려면 수업 담당자에게 문의해 주세요.", "If approval takes long or you want to withdraw your request, contact the course staff.")}{" "}
        {t("그동안 첫 화면의 ", "Meanwhile, use ")}
        <b>{t("둘러보기", "Browse")}</b>
        {t("로 지구본·위성·지진을 볼 수 있습니다.", " on the home screen to see the globe, satellites and earthquakes.")}
      </p>
    </section>
  );
}

/** 로그인 3번 실패로 잠긴 계정 안내 — 관리자에게 연락해 비밀번호를 재설정받으면 풀린다 */
function LockedNotice() {
  const { t } = useApp();
  return (
    <section role="alert" aria-label={t("계정 잠김", "Account locked")} className="mt-5 rounded-2xl bg-bad-soft p-4 ring-1 ring-bad/20">
      <p className="text-sm font-extrabold text-bad">{t(`비밀번호를 ${LOGIN_MAX_FAILURES}번 틀려 계정이 잠겼습니다`, `Your account is locked after ${LOGIN_MAX_FAILURES} wrong passwords`)}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
        {t(
          "관리자에게 이메일로 이름·학번·가입한 학교 이메일을 보내 비밀번호 재설정을 요청하세요. 관리자가 확인한 뒤 임시 비밀번호를 알려 드립니다.",
          "Email the admin your name, student ID and the school email you signed up with to ask for a reset. After checking, the admin gives you a temporary password.",
        )}
      </p>
      <p className="mt-2 text-xs text-ink-2">
        {t("관리자 이메일", "Admin email")}: <b className="select-all text-ink">{ADMIN_EMAIL}</b>
      </p>
      <Link href="/account-help" className="mt-3 inline-block rounded-lg bg-bad px-3 py-2 text-xs font-bold text-white hover:bg-bad/90">
        {t("재설정 방법 보기", "How to reset")}
      </Link>
    </section>
  );
}

/** 로그인 화면 아래: 아이디·비밀번호를 잊었을 때 */
function ForgotLink() {
  const { t } = useApp();
  return (
    <p className="mt-4 text-center text-sm text-muted">
      {t("아이디·비밀번호를 잊으셨나요?", "Forgot your ID or password?")}{" "}
      <Link href="/account-help" className="font-bold text-accent">
        {t("아이디·비밀번호 찾기", "Find ID or password")}
      </Link>
    </p>
  );
}

function AlreadyIn() {
  const acc = useAccount();
  const { t } = useApp();
  return (
    <Shell
      title={t("이미 로그인했습니다", "You're already logged in")}
      sub={t(`${acc.user?.username} 계정으로 로그인한 상태입니다.`, `You're logged in as ${acc.user?.username}.`)}
    >
      <Link href="/" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
        {t("탐색으로 가기", "Go to Explore")}
      </Link>
    </Shell>
  );
}

export function LoginForm() {
  const acc = useAccount();
  const { t, errorText } = useApp();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [lockedOut, setLockedOut] = useState(false);
  const [busy, setBusy] = useState(false);
  // 로그인 상태 유지 (기본 꺼짐 — 공용 PC에서 로그아웃을 잊어도 다음 사람이 들어가지 않게)
  const [remember, setRemember] = useState(false);

  if (acc.user && !busy) return <AlreadyIn />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setPending(false);
    setLockedOut(false);
    try {
      await login(username, password, remember);
      toast(t("로그인했습니다", "Logged in"));
      router.replace(AFTER_LOGIN);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "PENDING_APPROVAL") setPending(true);
      else if (err instanceof ApiClientError && err.code === "ACCOUNT_LOCKED") setLockedOut(true);
      else setError(errorText(err, "로그인하지 못했습니다.", "Login failed."));
      setBusy(false);
    }
  };

  return (
    <Shell title={t("로그인", "Log in")} sub={t("관리자 승인을 받은 회원만 로그인할 수 있습니다.", "Only members approved by an admin can log in.")}>
      {DEMO && <DemoNotice />}
      {pending && <PendingApproval where="login" />}
      {lockedOut && <LockedNotice />}
      <form onSubmit={submit} className={`mt-6 space-y-4 ${DEMO ? "opacity-70" : ""}`} aria-describedby={DEMO ? "demo-preview" : undefined} noValidate>
        <Field label={t("아이디", "ID")} id="login-username">
          <input id="login-username" className={input} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
        </Field>
        <Field label={t("비밀번호", "Password")} id="login-password">
          <input id="login-password" className={input} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <p className="-mt-2 text-xs text-muted">
          {t(
            `비밀번호를 ${LOGIN_MAX_FAILURES}번 틀리면 계정이 잠기고, 관리자에게 재설정을 요청해야 풀립니다.`,
            `After ${LOGIN_MAX_FAILURES} wrong passwords the account is locked until you ask the admin for a reset.`,
          )}
        </p>
        <div className="flex items-start gap-2.5">
          <input id="login-remember" type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} aria-describedby="login-remember-help" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
          <div className="text-sm">
            <label htmlFor="login-remember" className="font-semibold text-ink-2">
              {t("로그인 상태 유지", "Keep me logged in")}
            </label>
            <p id="login-remember-help" className="mt-0.5 text-xs leading-relaxed text-muted">
              {remember
                ? t("30일 동안 쓰지 않으면 로그아웃됩니다. 공용 PC에서는 켜지 마세요.", "You'll be logged out after 30 days without use. Don't use this on a shared computer.")
                : t("브라우저를 닫거나 12시간 동안 쓰지 않으면 로그아웃됩니다.", "You'll be logged out when you close the browser or after 12 hours without use.")}
            </p>
          </div>
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {error}
          </p>
        )}
        <button disabled={DEMO || busy || !username || !password} className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-accent/90 disabled:opacity-50">
          {busy ? t("로그인 중…", "Logging in…") : t("로그인", "Log in")}
        </button>
      </form>
      <ForgotLink />
      <p className="mt-2 text-center text-sm text-muted">
        {t("계정이 없나요?", "Don't have an account?")}{" "}
        <Link href="/signup" className="font-bold text-accent">
          {t("회원가입", "Sign up")}
        </Link>
      </p>
    </Shell>
  );
}

type Consent = "agreeTerms" | "agreePrivacy" | "over14" | "agreeOptional";

/** 동의 한 줄: 체크박스 + (필수/선택) + 자세히 보기 링크 */
function ConsentRow({ id, checked, onChange, required, label, href, error, children }: { id: Consent; checked: boolean; onChange: (v: boolean) => void; required: boolean; label: string; href?: string; error?: string | null; children?: ReactNode }) {
  const { t } = useApp();
  return (
    <div>
      <div className="flex items-start gap-2.5">
        <input id={`su-${id}`} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-invalid={!!error} className="mt-0.5 h-4 w-4 shrink-0 accent-accent" />
        <label htmlFor={`su-${id}`} className="flex-1 text-sm">
          <span className={required ? "font-bold text-accent" : "font-bold text-muted"}>{required ? t("(필수)", "(Required)") : t("(선택)", "(Optional)")}</span> {label}
        </label>
        {href && (
          <Link href={href} target="_blank" className="shrink-0 text-xs text-muted underline">
            {t("보기", "View")}
          </Link>
        )}
      </div>
      {children && <div className="ml-6.5 mt-1 text-xs leading-relaxed text-muted">{children}</div>}
      {error && <p className="ml-6.5 mt-1 text-xs font-semibold text-bad">{error}</p>}
    </div>
  );
}

export function SignupForm() {
  const acc = useAccount();
  const { t, lang, errorText } = useApp();
  const hints = signupHints(lang);
  const [f, setF] = useState({ username: "", password: "", confirm: "", schoolEmail: "", fullName: "", studentId: "", birthDate: "", gender: "" as Gender | "" });
  const [done, setDone] = useState(false);
  const [c, setC] = useState<Record<Consent, boolean>>({ agreeTerms: false, agreePrivacy: false, over14: false, agreeOptional: false });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = kstDate();

  const errors = useMemo(() => {
    const consents = requiredConsents(lang);
    const birthDate =
      !c.agreeOptional || !f.birthDate
        ? null
        : (checkBirthDate(f.birthDate, today, lang) ?? ((ageOn(f.birthDate, today) ?? 0) < MIN_SIGNUP_AGE ? consents.over14 : null));
    return {
      username: checkUsername(f.username.trim().toLowerCase(), lang),
      password: checkPassword(f.password, f.username.trim(), lang),
      confirm: f.confirm !== f.password ? (lang === "en" ? "Passwords don't match." : "비밀번호가 서로 다릅니다.") : null,
      schoolEmail: SCHOOL_DOMAINS.length ? checkSchoolEmail(f.schoolEmail.trim().toLowerCase(), SCHOOL_DOMAINS, lang) : signupClosedMessage(lang),
      fullName: checkFullName(f.fullName.trim(), lang),
      studentId: checkStudentId(f.studentId.trim(), lang),
      agreeTerms: c.agreeTerms ? null : consents.agreeTerms,
      agreePrivacy: c.agreePrivacy ? null : consents.agreePrivacy,
      over14: c.over14 ? null : consents.over14,
      birthDate,
    };
  }, [f, c, today, lang]);
  const age = c.agreeOptional && f.birthDate && !checkBirthDate(f.birthDate, today) ? ageOn(f.birthDate, today) : null;
  const show = (k: keyof typeof errors) => (touched[k] ? errors[k] : null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const consent = (k: Consent) => (v: boolean) => setC((p) => ({ ...p, [k]: v }));
  const all = Object.values(c).every(Boolean);

  if (done)
    return (
      <Shell
        title={t("가입 신청 완료", "Sign-up request sent")}
        sub={t("관리자가 이름·학번을 확인해 승인하면 로그인할 수 있습니다.", "You can log in once an admin checks your name and student ID and approves you.")}
      >
        <PendingApproval where="signup" />
        <p className="mt-3 text-xs text-muted">
          {t("신청한 아이디: ", "Requested ID: ")}
          <b className="text-ink-2">{f.username.trim().toLowerCase()}</b>
        </p>
        <Link href="/" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
          {t("첫 화면으로", "Back to home")}
        </Link>
      </Shell>
    );
  if (acc.user && !busy) return <AlreadyIn />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(Object.fromEntries(Object.keys(errors).map((k) => [k, true])));
    if (Object.values(errors).some(Boolean)) return;
    setBusy(true);
    setServerError(null);
    try {
      await signup({
        username: f.username.trim().toLowerCase(),
        password: f.password,
        schoolEmail: f.schoolEmail.trim().toLowerCase(),
        fullName: f.fullName.trim(),
        studentId: f.studentId.trim(),
        agreeTerms: c.agreeTerms,
        agreePrivacy: c.agreePrivacy,
        over14: c.over14,
        agreeOptional: c.agreeOptional,
        // 선택 동의를 하지 않았으면 생년월일·성별을 보내지 않는다
        ...(c.agreeOptional && { birthDate: f.birthDate, gender: f.gender }),
      });
      setDone(true);
    } catch (err) {
      setServerError(errorText(err, "가입하지 못했습니다.", "Sign-up failed."));
    }
    setBusy(false);
  };

  return (
    <Shell
      title={t("회원가입", "Sign up")}
      sub={t(
        "수업 관계자만 가입할 수 있습니다. 관리자가 이름·학번을 확인해 승인하면 로그인할 수 있습니다.",
        "Only people in the class can sign up. You can log in once an admin checks your name and student ID and approves you.",
      )}
    >
      {DEMO && <DemoNotice />}
      <form onSubmit={submit} className={`mt-6 space-y-4 ${DEMO ? "opacity-70" : ""}`} aria-describedby={DEMO ? "demo-preview" : undefined} noValidate>
        <Field label={t("아이디", "ID")} id="su-username" hint={hints.username} error={show("username")}>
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
        <Field label={t("비밀번호", "Password")} id="su-password" hint={hints.password} error={show("password")}>
          <input id="su-password" className={input} type="password" autoComplete="new-password" maxLength={64} value={f.password} onChange={set("password")} onBlur={blur("password")} aria-invalid={!!show("password")} aria-describedby="su-password-msg" />
        </Field>
        <Field label={t("비밀번호 확인", "Confirm password")} id="su-confirm" error={show("confirm")}>
          <input id="su-confirm" className={input} type="password" autoComplete="new-password" maxLength={64} value={f.confirm} onChange={set("confirm")} onBlur={blur("confirm")} aria-invalid={!!show("confirm")} aria-describedby="su-confirm-msg" />
        </Field>
        <Field
          label={t("학교 이메일", "School email")}
          id="su-email"
          hint={SCHOOL_DOMAINS.length ? t(`${SCHOOL_DOMAINS.map((d) => `@${d}`).join(", ")} 주소만`, `${SCHOOL_DOMAINS.map((d) => `@${d}`).join(", ")} addresses only`) : undefined}
          error={show("schoolEmail")}
        >
          <input id="su-email" className={input} type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={100} value={f.schoolEmail} onChange={set("schoolEmail")} onBlur={blur("schoolEmail")} aria-invalid={!!show("schoolEmail")} aria-describedby="su-email-msg" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("이름", "Name")} id="su-name" hint={hints.fullName} error={show("fullName")}>
            <input id="su-name" className={input} autoComplete="name" maxLength={30} value={f.fullName} onChange={set("fullName")} onBlur={blur("fullName")} aria-invalid={!!show("fullName")} aria-describedby="su-name-msg" />
          </Field>
          <Field label={t("학번", "Student ID")} id="su-sid" hint={hints.studentId} error={show("studentId")}>
            <input id="su-sid" className={input} inputMode="numeric" maxLength={12} value={f.studentId} onChange={set("studentId")} onBlur={blur("studentId")} aria-invalid={!!show("studentId")} aria-describedby="su-sid-msg" />
          </Field>
        </div>

        <fieldset className="space-y-3 rounded-2xl bg-soft p-4 ring-1 ring-line">
          <legend className="sr-only">{t("약관 동의", "Agreements")}</legend>
          <label className="flex items-center gap-2.5 border-b border-line pb-3 text-sm font-extrabold">
            <input
              type="checkbox"
              checked={all}
              onChange={(e) => setC({ agreeTerms: e.target.checked, agreePrivacy: e.target.checked, over14: e.target.checked, agreeOptional: e.target.checked })}
              className="h-4 w-4 accent-accent"
            />
            {t("전체 동의 (선택 항목 포함)", "Agree to all (including optional)")}
          </label>
          <ConsentRow id="agreeTerms" required checked={c.agreeTerms} onChange={consent("agreeTerms")} label={t("이용약관 동의", "Agree to the Terms of Service")} href="/terms" error={show("agreeTerms")} />
          <ConsentRow
            id="agreePrivacy"
            required
            checked={c.agreePrivacy}
            onChange={consent("agreePrivacy")}
            label={t("개인정보 수집·이용 동의", "Agree to the collection and use of personal information")}
            href="/privacy"
            error={show("agreePrivacy")}
          >
            {t(
              "항목: 아이디, 비밀번호(암호화 보관), 학교 이메일, 이름, 학번 · 목적: 회원 식별·로그인, 수업 관계자 확인(가입 승인), 관심 설정 저장 · 보유: 탈퇴·가입 거절 시 즉시 삭제. 동의하지 않으면 가입할 수 없습니다.",
              "Items: ID, password (stored encrypted), school email, name, student ID · Purpose: identifying members and login, confirming class membership (sign-up approval), saving interest settings · Retention: deleted immediately when you leave or your sign-up is declined. You can't sign up without agreeing.",
            )}
          </ConsentRow>
          <ConsentRow id="over14" required checked={c.over14} onChange={consent("over14")} label={t(`만 ${MIN_SIGNUP_AGE}세 이상입니다`, `I am ${MIN_SIGNUP_AGE} or older`)} error={show("over14")} />
          <ConsentRow
            id="agreeOptional"
            required={false}
            checked={c.agreeOptional}
            onChange={consent("agreeOptional")}
            label={t("생년월일·성별 수집·이용 동의", "Agree to the collection and use of date of birth and gender")}
            href="/privacy"
          >
            {t(
              "항목: 생년월일, 성별 · 목적: 내 정보에 나이·성별 표시 · 보유: 탈퇴 시 즉시 삭제. 동의하지 않아도 가입할 수 있습니다.",
              "Items: date of birth, gender · Purpose: showing your age and gender in your profile · Retention: deleted immediately when you leave. You can sign up without agreeing.",
            )}
          </ConsentRow>
        </fieldset>

        {c.agreeOptional && (
          <>
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <Field label={t("생년월일", "Date of birth")} id="su-birth" hint={t("선택 — 비워 둬도 됩니다", "Optional — you can leave it blank")} error={show("birthDate")}>
                <input id="su-birth" className={input} type="date" min="1900-01-01" max={today} value={f.birthDate} onChange={set("birthDate")} onBlur={blur("birthDate")} aria-invalid={!!show("birthDate")} aria-describedby="su-birth-msg" />
              </Field>
              <Field label={t("나이", "Age")} id="su-age">
                <output id="su-age" className="flex h-11 min-w-24 items-center justify-center rounded-xl bg-accent-soft px-3 text-sm font-bold text-accent" aria-live="polite">
                  {age == null ? t("자동 계산", "Calculated") : t(`만 ${age}세`, `${age}`)}
                </output>
              </Field>
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-bold">
                {t("성별", "Gender")} <span className="font-normal text-muted">{t("(선택)", "(optional)")}</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(GENDERS) as Gender[]).map((g) => (
                  <label
                    key={g}
                    className={`flex h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-semibold ring-1 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                      f.gender === g ? "bg-accent-soft text-accent ring-accent" : "bg-soft text-ink-2 ring-line hover:bg-white"
                    }`}
                  >
                    <input type="radio" name="gender" value={g} checked={f.gender === g} onChange={set("gender")} className="sr-only" />
                    {genderLabel(g, lang)}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {serverError && (
          <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {serverError}
          </p>
        )}
        <button disabled={DEMO || busy} className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-accent/90 disabled:opacity-50">
          {busy ? t("가입 중…", "Signing up…") : t("가입하기", "Sign up")}
        </button>
        <p className="text-center text-xs leading-relaxed text-muted">
          {t("비밀번호는 Supabase Auth가 암호화해 보관하며, 이 서비스는 원문을 저장하지 않습니다.", "Supabase Auth stores your password encrypted; this service never stores the plain text.")}
        </p>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {t("이미 계정이 있나요?", "Already have an account?")}{" "}
        <Link href="/login" className="font-bold text-accent">
          {t("로그인", "Log in")}
        </Link>
      </p>
    </Shell>
  );
}

/**
 * 찾기 메일 양식 (2026-12-01): 제목·본문을 복사 버튼으로 복사해 관리자 이메일로 보낸다. 작성 예시는 보여 주기만(복사 대상 아님).
 * 메일 쓰기 링크는 만들지 않는다. 브라우저가 클립보드를 막으면 글자를 선택해 두고 Ctrl+C로 복사하게 안내한다.
 */
function MailTemplate() {
  const { t, lang } = useApp();
  const tpl = accountHelpTemplate(lang);
  const [note, setNote] = useState<string | null>(null);
  const subjectRef = useRef<HTMLParagraphElement>(null);
  const bodyRef = useRef<HTMLPreElement>(null);

  const copy = async (text: string, el: HTMLElement | null, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote(t(`${what}을 복사했습니다.`, `Copied the ${what}.`));
    } catch {
      // 클립보드가 막힌 브라우저: 글자를 선택해 두고 직접 복사하게
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
      setNote(t(`${what}을 선택했습니다. Ctrl+C(맥은 ⌘+C)로 복사하세요.`, `Selected the ${what}. Press Ctrl+C (⌘+C on Mac) to copy.`));
    }
  };
  const btn = "shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-accent ring-1 ring-accent/30 hover:bg-accent-soft";

  return (
    <section aria-label={t("메일 양식", "Email template")} className="mt-4 rounded-2xl p-4 ring-1 ring-line">
      <h2 className="text-sm font-bold">{t("메일 양식 — 복사해서 채워 보내 주세요", "Email template — copy, fill in and send")}</h2>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted">{t("제목", "Subject")}</p>
          <p ref={subjectRef} className="break-words text-sm font-semibold">
            {tpl.subject}
          </p>
        </div>
        <button type="button" onClick={() => void copy(tpl.subject, subjectRef.current, t("제목", "subject"))} className={btn}>
          {t("제목 복사", "Copy subject")}
        </button>
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted">{t("본문", "Body")}</p>
          <button type="button" onClick={() => void copy(tpl.body, bodyRef.current, t("본문", "body"))} className={btn}>
            {t("본문 복사", "Copy body")}
          </button>
        </div>
        <pre ref={bodyRef} className="mt-1.5 whitespace-pre-wrap rounded-xl bg-soft px-3.5 py-3 font-sans text-sm leading-relaxed">
          {tpl.body}
        </pre>
      </div>
      <p role="status" className="mt-2 min-h-4 text-xs font-semibold text-accent">
        {note}
      </p>
      <div className="mt-2 rounded-xl border border-dashed border-line px-3.5 py-2.5">
        <p className="text-xs font-semibold text-muted">{t("작성 예시", "Example")}</p>
        <pre className="mt-1 whitespace-pre-wrap font-sans text-xs leading-relaxed text-ink-2">{tpl.example}</pre>
      </div>
      <p className="mt-2 text-xs text-muted">
        {t("기존 비밀번호는 적지 마세요. 가입한 학교 이메일에서 보내면 확인이 빠릅니다.", "Don't include your old password. Sending from your school email speeds up the check.")}
      </p>
    </section>
  );
}

/**
 * 아이디·비밀번호 찾기 (2026-12-01 변경): 관리자 이메일(ADMIN_EMAIL)로 직접 연락하는 방법만 안내한다.
 * 관리자가 이름·학번·학교 이메일을 가입 정보와 확인하고 /admin 회원 목록에서 비밀번호를 초기화한 뒤 아이디·임시 비밀번호를 알려 준다.
 * 입력 양식·저장은 없다. 이메일은 글자로만(한 번 누르면 전체 선택) — 메일 쓰기 링크는 만들지 않는다.
 */
export function AccountHelpGuide() {
  const acc = useAccount();
  const { t } = useApp();
  if (acc.user)
    return (
      <Shell title={t("이미 로그인했습니다", "You're already logged in")} sub={t("비밀번호는 내 정보·설정 → 비밀번호 변경에서 바꿀 수 있습니다.", "You can change your password in My info & settings → Change password.")}>
        <Link href="/settings#change-password" className="mt-6 block rounded-xl bg-accent py-3 text-center text-sm font-bold text-white">
          {t("내 정보·설정으로 가기", "Go to My info & settings")}
        </Link>
      </Shell>
    );

  const steps: [string, string][] = [
    [
      t("관리자에게 이메일 보내기", "Email the admin"),
      t(
        `관리자 이메일(${ADMIN_EMAIL})로 이름·학번·가입한 학교 이메일을 보내고, 아이디 찾기인지 비밀번호 재설정인지 적어 주세요. 가입한 학교 이메일에서 보내면 확인이 빠릅니다.`,
        `Email the admin (${ADMIN_EMAIL}) your name, student ID and the school email you signed up with, and say whether you need your ID or a password reset. Sending from your school email speeds up the check.`,
      ),
    ],
    [
      t("관리자 확인", "Admin check"),
      t(
        "관리자가 가입 정보와 같은지 확인한 뒤 비밀번호를 초기화합니다. 비밀번호를 3번 틀려 잠긴 계정도 이때 풀립니다.",
        "The admin checks your details against your sign-up and resets your password. A locked account is unlocked at the same time.",
      ),
    ],
    [
      t("아이디·임시 비밀번호 받기", "Get your ID and temporary password"),
      t("관리자에게 로그인 아이디와 임시 비밀번호를 받습니다.", "The admin gives you your login ID and a temporary password."),
    ],
    [
      t("로그인 후 비밀번호 변경", "Change it after logging in"),
      t(
        "임시 비밀번호로 로그인하면 \"지금 바꿔 주세요\" 안내가 뜹니다. 내 정보·설정 → 비밀번호 변경에서 바로 바꿔 주세요.",
        "After logging in with the temporary password you'll be asked to change it. Change it right away in My info & settings → Change password.",
      ),
    ],
  ];

  return (
    <Shell
      title={t("아이디·비밀번호 찾기", "Find ID or password")}
      sub={t("관리자에게 이메일로 연락하면 확인 후 아이디와 임시 비밀번호를 알려 드립니다.", "Email the admin; after checking, they'll give you your ID and a temporary password.")}
    >
      <div className="mt-5 rounded-2xl bg-accent-soft px-4 py-3">
        <p className="text-xs font-semibold text-muted">{t("관리자 이메일", "Admin email")}</p>
        <p className="mt-0.5 select-all text-lg font-extrabold text-accent">{ADMIN_EMAIL}</p>
      </div>
      <MailTemplate />
      <ol aria-label={t("찾는 순서", "Steps")} className="mt-6 space-y-4">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-extrabold text-accent">
              {i + 1}
            </span>
            <span className="text-sm">
              <b className="text-ink">{title}</b>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-2">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-5 rounded-xl bg-soft px-4 py-3 text-xs leading-relaxed text-muted">
        {t(
          "관리자는 기존 비밀번호를 묻지 않습니다. 임시 비밀번호는 다른 사람에게 알려 주지 마세요.",
          "The admin never asks for your old password. Don't share the temporary password with anyone.",
        )}
      </p>
      <p className="mt-4 text-center text-sm text-muted">
        {t("기억났나요?", "Remembered it?")}{" "}
        <Link href="/login" className="font-bold text-accent">
          {t("로그인", "Log in")}
        </Link>
      </p>
    </Shell>
  );
}
