"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { NotificationItem } from "@/lib/contracts/domain";
import { demoPersonalClient } from "@/lib/client/personal";
import { relativeTime } from "@/lib/client/format";
import { useApp } from "@/components/providers/AppProvider";
import { Gate } from "@/components/personal/Gate";
import { MatchBadge, StateBox, SyntheticBadge, displayTitle } from "@/components/shared/ui";

function NotificationsInner() {
  const { personal, lang, mode, refreshUnread } = useApp();
  const [data, setData] = useState<{ items: NotificationItem[]; unread_count: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sim, setSim] = useState<string | null>(null);

  const load = useCallback(() => {
    personal
      .listNotifications()
      .then((d) => {
        setData(d);
        refreshUnread();
      })
      .catch((e) => setErr(e.message));
  }, [personal, refreshUnread]);

  useEffect(load, [load]);

  if (err) return <StateBox kind="error" title="알림을 불러오지 못했습니다" onRetry={load}>{err}</StateBox>;
  if (!data) return <StateBox kind="loading" title="알림 불러오는 중" />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">읽지 않은 알림 {data.unread_count}개</p>
        <div className="flex gap-2">
          {mode === "demo" && (
            <button
              onClick={async () => {
                const r = await demoPersonalClient.simulateIngest();
                setSim(r.released ? `예시: “${r.released.title}” 수집됨` : "예시용 새 기사를 모두 수집했습니다.");
                load();
              }}
              className="rounded-xl bg-accent-soft px-3.5 py-2 text-sm font-semibold text-demo hover:bg-accent hover:text-white"
            >
              예시: 새 기사 1건 수집
            </button>
          )}
          <button
            disabled={data.unread_count === 0}
            onClick={async () => {
              await personal.markAllRead();
              load();
            }}
            className="rounded-xl bg-white px-3.5 py-2 text-sm font-semibold ring-1 ring-line hover:bg-soft disabled:opacity-40"
          >
            모두 읽음
          </button>
        </div>
      </div>
      {sim && <p role="status" className="text-xs text-demo">{sim} — 피드·알림 규칙(신규 사실·반복 보도·관심 설정)이 그대로 적용됩니다.</p>}

      {data.items.length === 0 ? (
        <StateBox kind="empty" title="알림이 없습니다">
          관심 등록 이후 새로 수집된, 관련성이 높은 기사만 알림으로 보냅니다. 등록 이전 기사는 피드에만 표시됩니다.
        </StateBox>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((n) => (
            <li key={n.id} className={`rounded-2xl p-4 ring-1 ${n.read_at ? "bg-white ring-line" : "bg-accent-soft/60 ring-accent/30"}`}>
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/news/${encodeURIComponent(n.article.id)}`}
                  onClick={() => !n.read_at && personal.markRead(n.id).then(refreshUnread)}
                  className="font-semibold hover:text-accent"
                >
                  {!n.read_at && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-accent align-middle" aria-label="읽지 않음" />}
                  {displayTitle(n.article, lang).text}
                </Link>
                {!n.read_at && (
                  <button
                    onClick={async () => {
                      await personal.markRead(n.id);
                      load();
                    }}
                    className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line"
                  >
                    읽음
                  </button>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                {n.matched.map((m) => (
                  <span key={m.entity.id} className="inline-flex items-center gap-1">
                    <b className={m.removed ? "text-muted line-through" : ""}>{m.entity.name[lang]}</b>
                    {m.removed && <span className="text-muted">(해제됨)</span>}
                    <MatchBadge type={m.type} />
                  </span>
                ))}
                {n.article.is_synthetic && <SyntheticBadge />}
                <span className="text-muted">· 알림 {relativeTime(n.created_at, lang)}</span>
              </div>
              <p className="mt-1 text-sm text-muted">이유: {n.reason[lang]}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight">알림</h1>
      <Gate>
        <NotificationsInner />
      </Gate>
    </div>
  );
}
