"use client";
// 관리자 화면: 가입 신청 승인·거절, 회원 탈퇴 처리. 권한은 서버(requireAdmin)가 세션으로 확인한다 — 이 화면은 보여 주기만.
// 관리자 지정은 SQL로만 한다 (docs/RUNBOOK.md 회원 승인 절).
import { useState } from "react";
import type { AdminUserRow } from "@/lib/auth/member";
import { ApiClientError, apiFetch } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { useAccount } from "@/lib/client/account";
import { formatDateTime } from "@/lib/client/format";
import { useApp } from "@/components/providers/AppProvider";
import { StateBox } from "@/components/shared/ui";

export default function AdminPage() {
  const acc = useAccount();
  const { timezone, lang } = useApp();
  const { state, reload } = useApi<AdminUserRow[]>(acc.user?.role === "admin" ? "/api/admin/users" : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  if (acc.status === "loading") return <StateBox kind="loading" title="확인 중" />;
  if (acc.user?.role !== "admin") return <StateBox kind="unsupported" title="관리자만 쓸 수 있는 화면입니다" />;

  const act = async (u: AdminUserRow, action: "approve" | "remove") => {
    const who = `${u.full_name ?? "(이름 없음)"} · ${u.username ?? u.user_id}`;
    if (action === "remove" && !window.confirm(`${who} 계정과 모든 개인 기록을 지웁니다. 되돌릴 수 없습니다. 계속할까요?`)) return;
    setBusy(u.user_id);
    setMessage(null);
    try {
      await apiFetch(`/api/admin/users/${u.user_id}`, { method: "POST", body: JSON.stringify({ action }) });
      setMessage({ tone: "ok", text: action === "approve" ? `${who} 승인했습니다.` : `${who} 삭제했습니다.` });
      reload();
    } catch (e) {
      setMessage({ tone: "bad", text: e instanceof ApiClientError ? e.message : "처리하지 못했습니다." });
    }
    setBusy(null);
  };

  const rows = state.status === "ok" ? state.data.data : [];
  const pending = rows.filter((r) => r.status === "pending");
  const members = rows.filter((r) => r.status === "approved");

  const table = (list: AdminUserRow[], kind: "pending" | "member") => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            {["이름", "학번", "학교 이메일", "아이디", kind === "pending" ? "신청" : "가입", ""].map((h) => (
              <th key={h} className="border-b border-line px-2 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.user_id} className="border-b border-line/60">
              <td className="px-2 py-2 font-semibold">
                {u.full_name ?? <span className="text-muted">—</span>}
                {u.role === "admin" && <span className="ml-1.5 rounded bg-accent-2-soft px-1.5 text-[11px] font-bold text-accent-2">관리자</span>}
              </td>
              <td className="px-2 py-2">{u.student_id ?? "—"}</td>
              <td className="px-2 py-2">{u.school_email ?? "—"}</td>
              <td className="px-2 py-2 text-muted">{u.username ?? "—"}</td>
              <td className="px-2 py-2 text-xs text-muted">{formatDateTime(u.created_at, timezone, lang)}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right">
                {kind === "pending" && (
                  <button disabled={!!busy} onClick={() => act(u, "approve")} className="mr-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">
                    승인
                  </button>
                )}
                {u.role !== "admin" && (
                  <button disabled={!!busy} onClick={() => act(u, "remove")} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-bad ring-1 ring-bad/30 disabled:opacity-50">
                    {kind === "pending" ? "거절(삭제)" : "탈퇴 처리"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <h1 className="text-2xl font-extrabold tracking-tight">관리자 · 회원 관리</h1>
      <p className="text-sm text-muted">이름·학번을 수강생 명단과 대조해 수업 관계자만 승인하세요. 거절하거나 탈퇴 처리하면 계정과 개인 기록이 즉시 삭제됩니다.</p>
      {message && (
        <p role="status" className={`rounded-xl px-4 py-2 text-sm font-semibold ${message.tone === "ok" ? "bg-accent-soft text-accent" : "bg-bad-soft text-bad"}`}>
          {message.text}
        </p>
      )}
      {state.status === "error" ? (
        <StateBox kind="error" title="목록을 불러오지 못했습니다" onRetry={reload}>
          {state.error.message}
        </StateBox>
      ) : state.status !== "ok" ? (
        <StateBox kind="loading" title="불러오는 중" />
      ) : (
        <>
          <section className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
            <h2 className="font-bold">승인 대기 {pending.length}명</h2>
            {pending.length ? table(pending, "pending") : <p className="mt-2 text-sm text-muted">대기 중인 가입 신청이 없습니다.</p>}
          </section>
          <section className="rounded-2xl bg-white p-5 shadow-[var(--shadow-card)]">
            <h2 className="font-bold">회원 {members.length}명</h2>
            {table(members, "member")}
          </section>
        </>
      )}
    </div>
  );
}
