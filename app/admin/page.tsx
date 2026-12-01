"use client";
// 관리자 화면: 가입 신청 승인·거절, 회원 탈퇴 처리, 비밀번호 재설정(로그인 3번 실패로 잠긴 계정 풀기 — 임시 비밀번호 표시를 켜
// 회원이 로그인하면 바꾸라는 배너가 뜬다). 아이디·비밀번호 찾기는 회원이 관리자에게 직접 연락하면(2026-12-01) 회원 검색으로 찾아 재설정한다.
// 권한은 서버(requireAdmin)가 세션으로 확인한다 — 이 화면은 보여 주기만. 관리자 지정은 환경 변수 ADMIN_USER_IDS (docs/RUNBOOK.md 5-1).
import { Fragment, useState } from "react";
import { matchesMemberSearch, type AdminUserRow } from "@/lib/auth/member";
import { apiFetch } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { useAccount } from "@/lib/client/account";
import { formatDateTime } from "@/lib/client/format";
import { useApp } from "@/components/providers/AppProvider";
import { StateBox } from "@/components/shared/ui";
import { checkPassword } from "@/lib/auth/rules";

export default function AdminPage() {
  const acc = useAccount();
  const { timezone, lang, t, errorText } = useApp();
  const { state, reload } = useApi<AdminUserRow[]>(acc.user?.role === "admin" ? "/api/admin/users" : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  /** 비밀번호 재설정 칸을 연 계정과 입력한 임시 비밀번호 */
  const [reset, setReset] = useState<{ id: string; password: string } | null>(null);
  /** 회원 검색어 (이름·학번·학교 이메일·아이디) */
  const [query, setQuery] = useState("");

  if (acc.status === "loading") return <StateBox kind="loading" title={t("확인 중", "Checking")} />;
  if (acc.user?.role !== "admin") return <StateBox kind="unsupported" title={t("관리자만 쓸 수 있는 화면입니다", "Only admins can use this page")} />;

  const act = async (u: AdminUserRow, action: "approve" | "remove") => {
    const who = `${u.full_name ?? t("(이름 없음)", "(no name)")} · ${u.username ?? u.user_id}`;
    if (
      action === "remove" &&
      !window.confirm(
        t(`${who} 계정과 모든 개인 기록을 지웁니다. 되돌릴 수 없습니다. 계속할까요?`, `This deletes the account ${who} and all its personal records. This can't be undone. Continue?`),
      )
    )
      return;
    setBusy(u.user_id);
    setMessage(null);
    try {
      await apiFetch(`/api/admin/users/${u.user_id}`, { method: "POST", body: JSON.stringify({ action }) });
      setMessage({ tone: "ok", text: action === "approve" ? t(`${who} 승인했습니다.`, `Approved ${who}.`) : t(`${who} 삭제했습니다.`, `Deleted ${who}.`) });
      reload();
    } catch (e) {
      setMessage({ tone: "bad", text: errorText(e, "처리하지 못했습니다.", "Couldn't complete the action.") });
    }
    setBusy(null);
  };

  const resetPassword = async (u: AdminUserRow) => {
    if (!reset || reset.id !== u.user_id) return;
    const who = `${u.full_name ?? t("(이름 없음)", "(no name)")} · ${u.username ?? u.user_id}`;
    const bad = checkPassword(reset.password, u.username ?? "", lang);
    if (bad) return setMessage({ tone: "bad", text: bad });
    setBusy(u.user_id);
    setMessage(null);
    try {
      await apiFetch(`/api/admin/users/${u.user_id}`, { method: "POST", body: JSON.stringify({ action: "reset_password", password: reset.password }) });
      setMessage({
        tone: "ok",
        text: t(
          `${who} 비밀번호를 바꾸고 잠금을 풀었습니다. 본인에게 아이디와 임시 비밀번호를 직접 알려 주세요 — 로그인하면 바꾸라는 안내가 뜹니다.`,
          `Reset the password for ${who} and unlocked the account. Give them their ID and the temporary password directly — they'll be asked to change it after logging in.`,
        ),
      });
      setReset(null);
      reload();
    } catch (e) {
      setMessage({ tone: "bad", text: errorText(e, "처리하지 못했습니다.", "Couldn't complete the action.") });
    }
    setBusy(null);
  };

  const rows = state.status === "ok" ? state.data.data : [];
  const pending = rows.filter((r) => r.status === "pending");
  const members = rows.filter((r) => r.status === "approved");
  const shown = members.filter((r) => matchesMemberSearch(r, query));

  const table = (list: AdminUserRow[], kind: "pending" | "member") => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            {[
              t("이름", "Name"),
              t("학번", "Student ID"),
              t("학교 이메일", "School email"),
              t("아이디", "ID"),
              kind === "pending" ? t("신청", "Requested") : t("가입", "Joined"),
              "",
            ].map((h) => (
              <th key={h} className="border-b border-line px-2 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((u) => (
            <Fragment key={u.user_id}>
            <tr className="border-b border-line/60">
              <td className="px-2 py-2 font-semibold">
                {u.full_name ?? <span className="text-muted">—</span>}
                {u.role === "admin" && <span className="ml-1.5 rounded bg-accent-2-soft px-1.5 text-[11px] font-bold text-accent-2">{t("관리자", "Admin")}</span>}
                {u.locked && <span className="ml-1.5 rounded bg-bad-soft px-1.5 text-[11px] font-bold text-bad">{t("잠김", "Locked")}</span>}
              </td>
              <td className="px-2 py-2">{u.student_id ?? "—"}</td>
              <td className="px-2 py-2">{u.school_email ?? "—"}</td>
              <td className="px-2 py-2 text-muted">{u.username ?? "—"}</td>
              <td className="px-2 py-2 text-xs text-muted">{formatDateTime(u.created_at, timezone, lang)}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right">
                {kind === "pending" && (
                  <button disabled={!!busy} onClick={() => act(u, "approve")} className="mr-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                    {t("승인", "Approve")}
                  </button>
                )}
                {kind === "member" && u.username !== acc.user?.username && (
                  <button
                    disabled={!!busy}
                    aria-expanded={reset?.id === u.user_id}
                    onClick={() => setReset((r) => (r?.id === u.user_id ? null : { id: u.user_id, password: "" }))}
                    className={`mr-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ring-1 disabled:opacity-50 ${u.locked ? "bg-bad text-white ring-bad" : "bg-white text-ink-2 ring-line"}`}
                  >
                    {t("비밀번호 재설정", "Reset password")}
                  </button>
                )}
                {u.role !== "admin" && (
                  <button disabled={!!busy} onClick={() => act(u, "remove")} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-bad ring-1 ring-bad/30 disabled:opacity-50">
                    {kind === "pending" ? t("거절(삭제)", "Decline (delete)") : t("탈퇴 처리", "Remove member")}
                  </button>
                )}
              </td>
            </tr>
            {reset?.id === u.user_id && (
              <tr className="border-b border-line/60 bg-soft/60">
                <td colSpan={6} className="px-2 py-3">
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void resetPassword(u);
                    }}
                  >
                    <label className="flex flex-col gap-1 text-xs font-bold">
                      {t("임시 비밀번호 (8~64자, 영문+숫자)", "Temporary password (8–64 chars, letters + numbers)")}
                      <input
                        type="text"
                        autoComplete="off"
                        value={reset.password}
                        onChange={(e) => setReset({ id: u.user_id, password: e.target.value })}
                        className="h-9 w-64 rounded-lg bg-white px-3 text-sm font-normal ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
                      />
                    </label>
                    <button disabled={!!busy || !reset.password} className="h-9 rounded-lg bg-accent px-3 text-xs font-bold text-white disabled:opacity-50">
                      {t("바꾸고 잠금 풀기", "Change and unlock")}
                    </button>
                    <button type="button" onClick={() => setReset(null)} className="h-9 rounded-lg bg-white px-3 text-xs font-semibold ring-1 ring-line">
                      {t("취소", "Cancel")}
                    </button>
                    <p className="w-full text-xs text-muted">
                      {t(
                        "이름·학번·학교 이메일이 가입 정보와 같은지 확인한 뒤 바꾸세요. 아이디와 임시 비밀번호는 본인에게만 직접 알려 주세요. 회원이 로그인하면 바꾸라는 안내가 뜹니다.",
                        "Check that the name, student ID and school email match the sign-up first. Give the ID and temporary password only to that person. They'll be asked to change it after logging in.",
                      )}
                    </p>
                  </form>
                </td>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <h1 className="text-2xl font-extrabold tracking-tight">{t("관리자 · 회원 관리", "Admin · Members")}</h1>
      <p className="text-sm text-muted">
        {t(
          "이름·학번을 수강생 명단과 대조해 수업 관계자만 승인하세요. 거절하거나 탈퇴 처리하면 계정과 개인 기록이 즉시 삭제됩니다. 아이디·비밀번호를 잊었거나 3번 틀려 '잠김'이 된 회원이 연락하면, 아래 검색으로 찾아 본인 확인 후 비밀번호를 재설정하고 아이디와 임시 비밀번호를 직접 알려 주세요.",
          "Check names and student IDs against the class roster and approve only people in the class. Declining or removing a member deletes the account and personal records immediately. When a member who forgot their ID or password (or is 'Locked' after 3 wrong passwords) contacts you, find them with the search below, verify them, reset the password and give them their ID and temporary password directly.",
        )}
      </p>
      {message && (
        <p role="status" className={`rounded-xl px-4 py-2 text-sm font-semibold ${message.tone === "ok" ? "bg-accent-soft text-accent" : "bg-bad-soft text-bad"}`}>
          {message.text}
        </p>
      )}
      {state.status === "error" ? (
        <StateBox kind="error" title={t("목록을 불러오지 못했습니다", "Couldn't load the list")} onRetry={reload}>
          {errorText(state.error, state.error.message, "Please try again.")}
        </StateBox>
      ) : state.status !== "ok" ? (
        <StateBox kind="loading" title={t("불러오는 중", "Loading")} />
      ) : (
        <>
          <section className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
            <h2 className="font-bold">{t(`승인 대기 ${pending.length}명`, `Pending approval: ${pending.length}`)}</h2>
            {pending.length ? table(pending, "pending") : <p className="mt-2 text-sm text-muted">{t("대기 중인 가입 신청이 없습니다.", "No pending sign-up requests.")}</p>}
          </section>
          <section className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold">{t(`회원 ${members.length}명`, `Members: ${members.length}`)}</h2>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={t("회원 검색", "Search members")}
                placeholder={t("이름·학번·학교 이메일·아이디로 검색", "Search by name, student ID, school email or ID")}
                className="h-10 w-full max-w-sm rounded-xl bg-soft px-3.5 text-sm ring-1 ring-line outline-none focus:bg-white focus:ring-2 focus:ring-accent"
              />
            </div>
            {shown.length ? (
              table(shown, "member")
            ) : (
              <p className="mt-3 text-sm text-muted">{t("검색과 맞는 회원이 없습니다.", "No members match your search.")}</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
