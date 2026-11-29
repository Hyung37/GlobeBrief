"use client";
// 관리자 화면: 아이디·비밀번호 찾기 요청 (2026-11-29). 사용자가 보낸 이름·학번·학교 이메일을 가입 정보와 대조한 결과를 보여 주고,
// 비밀번호 재설정(임시 비밀번호) → 안내 메일 쓰기(관리자 메일 프로그램, 가입한 학교 이메일로) → 처리 완료 순서로 처리한다.
// 권한은 서버(requireAdmin)가 세션으로 확인한다 — 이 화면은 보여 주기만.
import { useState } from "react";
import { ACCOUNT_REQUEST_KEEP_DAYS, requestMailto, type AccountRequestKind, type AccountRequestRow } from "@/lib/auth/account-request";
import { checkPassword } from "@/lib/auth/rules";
import { apiFetch } from "@/lib/client/api";
import { refreshAdminRequestCount } from "@/lib/client/admin-requests";
import { formatDateTime } from "@/lib/client/format";
import { useApi } from "@/lib/client/hooks";
import { useApp } from "@/components/providers/AppProvider";
import { StateBox } from "@/components/shared/ui";

type Note = { tone: "ok" | "bad"; text: string } | null;

function KindBadges({ kinds }: { kinds: AccountRequestKind[] }) {
  const { t } = useApp();
  const label: Record<AccountRequestKind, string> = { username: t("아이디 찾기", "Find ID"), password: t("비밀번호 재설정", "Reset password") };
  return (
    <span className="flex flex-wrap gap-1">
      {kinds.map((k) => (
        <span key={k} className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${k === "password" ? "bg-bad-soft text-bad" : "bg-accent-soft text-accent"}`}>
          {label[k]}
        </span>
      ))}
    </span>
  );
}

function RequestCard({ r, onChanged }: { r: AccountRequestRow; onChanged: (note: Note, usersChanged?: boolean) => void }) {
  const { t, lang, timezone, errorText } = useApp();
  const [temp, setTemp] = useState("");
  /** 방금 정한 임시 비밀번호 (안내 메일에 넣는다 — 이 화면 메모리에만 있고 저장하지 않음) */
  const [setPw, setSetPw] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const m = r.match;
  const wantsPassword = r.kinds.includes("password");
  const canReset = !!m && m.role !== "admin";
  const needsReset = wantsPassword && canReset && !setPw;

  const resetPassword = async () => {
    if (!m) return;
    const bad = checkPassword(temp, m.username ?? "", lang);
    if (bad) return onChanged({ tone: "bad", text: bad });
    setBusy(true);
    try {
      await apiFetch(`/api/admin/users/${m.user_id}`, { method: "POST", body: JSON.stringify({ action: "reset_password", password: temp }) });
      setSetPw(temp);
      setTemp("");
      onChanged({ tone: "ok", text: t(`${m.username} 비밀번호를 바꾸고 잠금을 풀었습니다. 이제 안내 메일을 보내세요.`, `Reset ${m.username}'s password and unlocked the account. Now send the email.`) }, true);
    } catch (e) {
      onChanged({ tone: "bad", text: errorText(e, "비밀번호를 바꾸지 못했습니다.", "Couldn't reset the password.") });
    }
    setBusy(false);
  };

  const finish = async (action: "done" | "reject") => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/account-requests/${r.id}`, { method: "POST", body: JSON.stringify({ action }) });
      onChanged({ tone: "ok", text: action === "done" ? t("요청을 처리 완료로 옮겼습니다.", "Marked the request as done.") : t("요청을 '처리 안 함'으로 옮겼습니다.", "Marked the request as not handled.") });
    } catch (e) {
      onChanged({ tone: "bad", text: errorText(e, "처리하지 못했습니다.", "Couldn't update the request.") });
    }
    setBusy(false);
  };

  const mail = requestMailto({ to: r.school_email, username: m?.username ?? null, tempPassword: setPw, matched: !!m });

  return (
    <li className="rounded-xl p-4 ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <KindBadges kinds={r.kinds} />
        <span className="text-xs text-muted">{t(`${formatDateTime(r.created_at, timezone, lang)} 접수`, `Received ${formatDateTime(r.created_at, timezone, lang)}`)}</span>
      </div>
      <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-xs font-semibold text-muted">{t("보낸 정보", "Sent")}</dt>
        <dd className="font-semibold">
          {r.full_name} · {r.student_id} · {r.school_email}
        </dd>
      </dl>

      {m ? (
        <div className="mt-3 rounded-lg bg-accent-soft/60 px-3 py-2 text-sm">
          <p>
            <b className="text-accent">{t("✓ 이름·학번·학교 이메일이 모두 일치하는 계정", "✓ Account matching name, student ID and school email")}</b>
            {": "}
            <b>{m.username ?? "—"}</b>
            <span className="ml-1.5 text-xs text-muted">{m.status === "approved" ? t("승인됨", "Approved") : t("승인 대기", "Pending approval")}</span>
            {m.locked && <span className="ml-1.5 rounded bg-bad-soft px-1.5 text-[11px] font-bold text-bad">{t("잠김", "Locked")}</span>}
          </p>
          {m.role === "admin" && (
            <p className="mt-1 text-xs text-bad">{t("관리자 계정은 여기서 재설정할 수 없습니다 (Supabase 대시보드에서 처리).", "Admin accounts can't be reset here (use the Supabase dashboard).")}</p>
          )}
          {m.status !== "approved" && <p className="mt-1 text-xs text-muted">{t("승인 대기 계정입니다 — 승인해야 로그인할 수 있습니다.", "This account is pending — it can log in only after approval.")}</p>}
        </div>
      ) : (
        <div className="mt-3 rounded-lg bg-bad-soft/60 px-3 py-2 text-sm">
          <p className="font-bold text-bad">{t("✗ 모두 일치하는 계정이 없습니다", "✗ No account matches all three")}</p>
          {r.similar.length > 0 ? (
            <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
              {r.similar.map((s) => (
                <li key={s.user_id}>
                  {t("비슷한 계정: ", "Similar: ")}
                  <b>{s.full_name ?? "—"}</b> ({s.username ?? "—"}) · {s.student_id ?? "—"} · {s.school_email ?? "—"}
                  <span className="ml-1 text-muted">
                    — {s.same.map((x) => ({ name: t("이름", "name"), student_id: t("학번", "student ID"), email: t("이메일", "email") })[x]).join("·")} {t("같음", "same")}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 text-xs text-muted">{t("비슷한 계정도 없습니다. 장난 요청이거나 가입하지 않은 사람일 수 있습니다.", "No similar accounts either — it may be a prank or someone who never signed up.")}</p>
          )}
        </div>
      )}

      {wantsPassword && canReset && !setPw && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void resetPassword();
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-bold">
            {t("① 임시 비밀번호 (8~64자, 영문+숫자)", "① Temporary password (8–64 chars, letters + numbers)")}
            <input
              type="text"
              autoComplete="off"
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
              className="h-9 w-56 rounded-lg bg-white px-3 text-sm font-normal ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
          <button disabled={busy || !temp} className="h-9 rounded-lg bg-accent px-3 text-xs font-bold text-white disabled:opacity-50">
            {t("바꾸고 잠금 풀기", "Change and unlock")}
          </button>
        </form>
      )}
      {setPw && <p className="mt-3 text-xs font-semibold text-accent">{t("임시 비밀번호를 정했습니다. 회원이 로그인하면 바꾸라는 안내가 뜹니다.", "Temporary password set. The member will be asked to change it after logging in.")}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {needsReset ? (
          <span className="text-xs text-muted">{t("② 임시 비밀번호를 정하면 안내 메일을 쓸 수 있습니다", "② Set the temporary password first, then write the email")}</span>
        ) : (
          <a href={mail} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-accent ring-1 ring-accent/40 hover:bg-accent-soft">
            {wantsPassword && canReset ? t("② 안내 메일 쓰기", "② Write the email") : t("안내 메일 쓰기", "Write the email")}
          </a>
        )}
        {m && (
          <button disabled={busy || needsReset} onClick={() => void finish("done")} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
            {wantsPassword && canReset ? t("③ 메일 보냈음 · 처리 완료", "③ Email sent · Done") : t("메일 보냈음 · 처리 완료", "Email sent · Done")}
          </button>
        )}
        <button disabled={busy} onClick={() => void finish("reject")} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-ink-2 ring-1 ring-line disabled:opacity-50">
          {t("처리 안 함", "Don't handle")}
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        {t(
          "안내 메일은 이 컴퓨터의 메일 프로그램으로 열립니다. 받는 사람이 가입한 학교 이메일인지 확인하고 보내세요.",
          "The email opens in this computer's mail app. Check that it goes to the school email the member signed up with.",
        )}
      </p>
    </li>
  );
}

/** 관리자 화면 맨 위: 처리할 요청 + 최근 처리한 요청 */
export function AdminAccountRequests({ onUsersChanged }: { onUsersChanged: () => void }) {
  const { t, lang, timezone, errorText } = useApp();
  const { state, reload } = useApi<AccountRequestRow[]>("/api/admin/account-requests");
  const [note, setNote] = useState<Note>(null);

  const rows = state.status === "ok" ? state.data.data : [];
  const open = rows.filter((r) => r.status === "open").sort((a, b) => a.created_at.localeCompare(b.created_at)); // 오래된 것부터
  const handled = rows.filter((r) => r.status !== "open");

  const changed = (n: Note, usersChanged = false) => {
    setNote(n);
    if (n?.tone !== "ok") return;
    if (usersChanged) onUsersChanged();
    else {
      reload();
      void refreshAdminRequestCount();
    }
  };

  return (
    <section className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
      <h2 className="font-bold">
        {t(`아이디·비밀번호 찾기 요청 ${open.length}건`, `Account requests: ${open.length}`)}
        {open.length > 0 && <span className="ml-2 rounded-full bg-bad px-2 py-0.5 text-xs font-bold text-white">{t("처리 필요", "To handle")}</span>}
      </h2>
      <p className="mt-1 text-xs text-muted">
        {t(
          `사용자가 보낸 정보와 가입 정보를 대조했습니다. 결과는 사용자 화면에 보이지 않으니 가입한 학교 이메일로 안내해 주세요. 요청은 접수 ${ACCOUNT_REQUEST_KEEP_DAYS}일 뒤 자동으로 지워집니다.`,
          `Each request is compared with sign-up details. Users don't see the result, so reply to their registered school email. Requests are deleted ${ACCOUNT_REQUEST_KEEP_DAYS} days after they arrive.`,
        )}
      </p>
      {note && (
        <p role="status" className={`mt-3 rounded-xl px-4 py-2 text-sm font-semibold ${note.tone === "ok" ? "bg-accent-soft text-accent" : "bg-bad-soft text-bad"}`}>
          {note.text}
        </p>
      )}
      {state.status === "error" ? (
        <StateBox kind="error" title={t("요청을 불러오지 못했습니다", "Couldn't load requests")} onRetry={reload}>
          {errorText(state.error, state.error.message, "Please try again.")}
        </StateBox>
      ) : state.status !== "ok" ? (
        <div className="skeleton mt-3 h-24 rounded-xl" />
      ) : open.length ? (
        <ul className="mt-3 space-y-3">
          {open.map((r) => (
            <RequestCard key={r.id} r={r} onChanged={changed} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">{t("처리할 요청이 없습니다.", "No requests to handle.")}</p>
      )}
      {handled.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-ink-2">{t(`최근 처리한 요청 ${handled.length}건`, `Recently handled: ${handled.length}`)}</summary>
          <ul className="mt-2 divide-y divide-line/60 text-sm">
            {handled.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                <KindBadges kinds={r.kinds} />
                <span className="font-semibold">{r.full_name}</span>
                <span className="text-xs text-muted">{r.school_email}</span>
                <span className={`rounded px-1.5 text-[11px] font-bold ${r.status === "done" ? "bg-accent-soft text-accent" : "bg-soft text-muted"}`}>
                  {r.status === "done" ? t("처리 완료", "Done") : t("처리 안 함", "Not handled")}
                </span>
                {r.handled_at && <span className="ml-auto text-xs text-muted">{formatDateTime(r.handled_at, timezone, lang)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
