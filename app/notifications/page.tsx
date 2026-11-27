"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { NotificationItem } from "@/lib/contracts/domain";
import { relativeTime } from "@/lib/client/format";
import { useApp } from "@/components/providers/AppProvider";
import { Gate } from "@/components/personal/Gate";
import { MatchBadge, StateBox, SyntheticBadge, displayTitle } from "@/components/shared/ui";

function NotificationsInner() {
  const { personal, lang, mode, refreshUnread, t, errorText } = useApp();
  const [data, setData] = useState<{ items: NotificationItem[]; unread_count: number } | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const load = useCallback(() => {
    personal
      .listNotifications()
      .then((d) => {
        setErr(null); // 다시 시도에 성공하면 오류 칸을 걷는다
        setData(d);
        refreshUnread();
      })
      .catch((e: unknown) => setErr(e ?? new Error()));
  }, [personal, refreshUnread]);

  useEffect(load, [load]);

  if (err)
    return (
      <StateBox kind="error" title={t("알림을 불러오지 못했습니다", "Couldn't load notifications")} onRetry={load}>
        {errorText(err, err instanceof Error ? err.message : "", "Please try again.")}
      </StateBox>
    );
  if (!data) return <StateBox kind="loading" title={t("알림 불러오는 중", "Loading notifications")} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t(`읽지 않은 알림 ${data.unread_count}개`, `${data.unread_count} unread`)}</p>
        <div className="flex gap-2">
          <button
            disabled={data.unread_count === 0}
            onClick={async () => {
              try {
                await personal.markAllRead();
              } catch (e) {
                setErr(e ?? new Error());
                return;
              }
              load();
            }}
            className="rounded-xl bg-white px-3.5 py-2 text-sm font-semibold ring-1 ring-line hover:bg-soft disabled:opacity-40"
          >
            {t("모두 읽음", "Mark all read")}
          </button>
        </div>
      </div>
      {mode === "demo" ? (
        <StateBox kind="pending" title={t("알림 준비 중", "Notifications coming soon")}>
          {t(
            "실제 뉴스 수집과 AI 분석이 연결되면, 관심 등록 이후 새로 수집된 관련 기사를 알림으로 보냅니다.",
            "Once live news collection and AI analysis are connected, you'll be notified of related articles collected after you follow a topic.",
          )}
        </StateBox>
      ) : data.items.length === 0 ? (
        <StateBox kind="empty" title={t("알림이 없습니다", "No notifications")}>
          {t(
            "관심 등록 이후 새로 수집된, 관련성이 높은 기사만 알림으로 보냅니다. 등록 이전 기사는 피드에만 표시됩니다.",
            "Only highly relevant articles collected after you follow a topic are sent as notifications. Earlier articles appear only in your feed.",
          )}
        </StateBox>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((n) => (
            <li key={n.id} className={`rounded-2xl p-4 ring-1 ${n.read_at ? "bg-white ring-line" : "bg-accent-soft/60 ring-accent/30"}`}>
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/news/${encodeURIComponent(n.article.id)}`}
                  onClick={() => !n.read_at && personal.markRead(n.id).then(refreshUnread, () => {})}
                  className="font-semibold hover:text-accent"
                >
                  {!n.read_at && <span className="mr-1 inline-block h-2 w-2 rounded-full bg-accent align-middle" aria-label={t("읽지 않음", "Unread")} />}
                  {displayTitle(n.article, lang).text}
                </Link>
                {!n.read_at && (
                  <button
                    onClick={async () => {
                      try {
                        await personal.markRead(n.id);
                      } catch (e) {
                        setErr(e ?? new Error());
                        return;
                      }
                      load();
                    }}
                    className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line"
                  >
                    {t("읽음", "Mark read")}
                  </button>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                {n.matched.map((m) => (
                  <span key={m.entity.id} className="inline-flex items-center gap-1">
                    <b className={m.removed ? "text-muted line-through" : ""}>{m.entity.name[lang]}</b>
                    {m.removed && <span className="text-muted">{t("(해제됨)", "(unfollowed)")}</span>}
                    <MatchBadge type={m.type} />
                  </span>
                ))}
                {n.article.is_synthetic && <SyntheticBadge />}
                <span className="text-muted">{t(`· 알림 ${relativeTime(n.created_at, lang)}`, `· Notified ${relativeTime(n.created_at, lang)}`)}</span>
              </div>
              <p className="mt-1 text-sm text-muted">{t(`이유: ${n.reason[lang]}`, `Reason: ${n.reason[lang]}`)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function NotificationsPage() {
  const { t } = useApp();
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight">{t("알림", "Notifications")}</h1>
      <Gate>
        <NotificationsInner />
      </Gate>
    </div>
  );
}
