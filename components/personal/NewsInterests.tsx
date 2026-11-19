"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { EntityType } from "@/lib/contracts/ai";
import { MAX_INTERESTS_PER_USER, type Entity, type Interest } from "@/lib/contracts/domain";
import { apiFetch } from "@/lib/client/api";
import { useApp } from "@/components/providers/AppProvider";
import { useAccount } from "@/lib/client/account";
import { Gate } from "@/components/personal/Gate";
import { StateBox } from "@/components/shared/ui";
import type { InterestSettings } from "@/lib/client/personal";

const TYPE_LABEL: Record<EntityType, { ko: string; en: string }> = {
  country: { ko: "국가", en: "Country" },
  company: { ko: "기업", en: "Company" },
  industry: { ko: "산업", en: "Industry" },
  event: { ko: "사건", en: "Event" },
  instrument: { ko: "자산", en: "Asset" },
};
const TYPES: EntityType[] = ["country", "company", "industry", "event"];

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange(v: boolean): void; hint?: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[#1f6feb]" />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

function InterestsInner() {
  const { personal, lang, t, errorText } = useApp();
  const [interests, setInterests] = useState<Interest[] | null>(null);
  const [catalog, setCatalog] = useState<Entity[] | null>(null);
  const initialQ = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(initialQ);
  const [type, setType] = useState<EntityType | null>(null);
  // 오류는 원래 값으로 두고 그릴 때 표시 언어 문장으로 바꾼다
  const [err, setErr] = useState<{ e: unknown } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    personal.listInterests().then(setInterests).catch((e: unknown) => setErr({ e }));
  }, [personal]);

  useEffect(() => {
    const ctl = new AbortController();
    const qs = new URLSearchParams({ q });
    if (type) qs.set("type", type);
    const timer = setTimeout(() => {
      apiFetch<Entity[]>(`/api/entities?${qs}`, { signal: ctl.signal })
        .then((r) => setCatalog(r.data))
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q, type]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr({ e });
    } finally {
      setBusy(null);
    }
  };

  const add = (e: Entity) =>
    act(e.id, async () => {
      const created = await personal.createInterest(e.id, { include_indirect: true, high_importance_only: false, notifications_enabled: true });
      setInterests((cur) => (cur?.some((x) => x.id === created.id) ? cur : [...(cur ?? []), created]));
    });

  const update = (i: Interest, patch: Partial<InterestSettings>) =>
    act(i.id, async () => {
      const u = await personal.updateInterest(i.id, patch);
      setInterests((cur) => cur?.map((x) => (x.id === u.id ? u : x)) ?? null);
    });

  const remove = (i: Interest) =>
    act(i.id, async () => {
      await personal.deleteInterest(i.id);
      setInterests((cur) => cur?.filter((x) => x.id !== i.id) ?? null);
    });

  const errMsg = err && errorText(err.e, "알 수 없는 오류가 발생했습니다.", "Something went wrong.");
  if (!interests)
    return err ? (
      <StateBox kind="error" title={t("관심 목록을 불러오지 못했습니다", "Couldn't load your topics")}>{errMsg}</StateBox>
    ) : (
      <StateBox kind="loading" title={t("불러오는 중", "Loading")} />
    );
  const followed = new Set(interests.map((i) => i.entity.id));
  const full = interests.length >= MAX_INTERESTS_PER_USER;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-labelledby="mine" className="flex flex-col gap-3 rounded-2xl bg-soft p-4">
        <h3 id="mine" className="font-bold">
          {t("내 알림 대상", "My alert topics")} <span className="text-sm font-normal text-muted">({interests.length}/{MAX_INTERESTS_PER_USER})</span>
        </h3>
        {err && <StateBox kind="error" title={t("처리하지 못했습니다", "Couldn't complete that")}>{errMsg}</StateBox>}
        {interests.length === 0 && (
          <StateBox kind="empty" title={t("아직 등록한 대상이 없습니다", "No topics yet")}>
            {t("오른쪽 카탈로그에서 선택하세요.", "Pick one from the catalog.")}
          </StateBox>
        )}
        <ul className="flex flex-col gap-2">
          {interests.map((i) => (
            <li key={i.id} className="rounded-xl bg-white p-4 ring-1 ring-line">
              <div className="flex items-center justify-between gap-2">
                <span>
                  <b>{i.entity.name[lang]}</b> <span className="text-xs text-muted">{TYPE_LABEL[i.entity.type][lang]}</span>
                </span>
                <button disabled={busy === i.id} onClick={() => remove(i)} className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line hover:text-bad">
                  {t("해제", "Remove")}
                </button>
              </div>
              <fieldset disabled={busy === i.id} className="mt-2 grid gap-1.5">
                <legend className="sr-only">{t(`${i.entity.name[lang]} 설정`, `${i.entity.name[lang]} settings`)}</legend>
                <Toggle
                  label={t("간접 관련 포함", "Include indirect links")}
                  hint={t("꺼두면 직접 관련 기사만 받습니다", "When off, you only get directly related articles")}
                  checked={i.include_indirect}
                  onChange={(v) => update(i, { include_indirect: v })}
                />
                <Toggle label={t("중요도 높음만", "High importance only")} checked={i.high_importance_only} onChange={(v) => update(i, { high_importance_only: v })} />
                <Toggle label={t("새 소식 알림", "Notify me of new stories")} checked={i.notifications_enabled} onChange={(v) => update(i, { notifications_enabled: v })} />
              </fieldset>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cat" className="flex flex-col gap-3 rounded-2xl bg-soft p-4">
        <h3 id="cat" className="font-bold">{t("카탈로그", "Catalog")}</h3>
        <p className="text-xs text-muted">
          {t(
            "검증된 초기 카탈로그에서 선택합니다. 같은 대상의 한국어·영어 표기는 하나로 관리됩니다.",
            "Choose from a reviewed starter catalog. Korean and English names of the same topic are treated as one.",
          )}
        </p>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("검색 (예: 삼성전자, Samsung Electronics, 반도체)", "Search (e.g. Samsung Electronics, semiconductors, 반도체)")}
          aria-label={t("관심 대상 검색", "Search topics")}
          className="h-10 rounded-xl border border-line bg-white px-3 text-sm focus:border-accent"
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("유형", "Type")}>
          {[null, ...TYPES].map((ty) => (
            <button key={ty ?? "all"} aria-pressed={type === ty} onClick={() => setType(ty)} className={`rounded-full px-3 py-1 text-xs font-medium ${type === ty ? "bg-accent text-white" : "bg-soft text-ink-2 ring-1 ring-line"}`}>
              {ty ? TYPE_LABEL[ty][lang] : t("전체", "All")}
            </button>
          ))}
        </div>
        {full && (
          <StateBox kind="unsupported" title={t(`최대 ${MAX_INTERESTS_PER_USER}개까지 등록할 수 있습니다`, `You can add up to ${MAX_INTERESTS_PER_USER} topics`)}>
            {t("기존 항목을 해제한 뒤 추가하세요.", "Remove one before adding another.")}
          </StateBox>
        )}
        {catalog === null ? (
          <StateBox kind="loading" title={t("카탈로그 불러오는 중", "Loading catalog")} />
        ) : catalog.length === 0 ? (
          <StateBox kind="empty" title={t("검색 결과가 없습니다", "No results")}>
            {t("자유 입력 대상은 아직 지원하지 않습니다.", "Custom topics aren't supported yet.")}
          </StateBox>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {catalog.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ring-1 ring-line">
                <span>
                  {e.name[lang]} <span className="text-xs text-muted">{TYPE_LABEL[e.type][lang]} · {lang === "ko" ? e.name.en : e.name.ko}</span>
                </span>
                <button
                  disabled={followed.has(e.id) || full || busy === e.id}
                  onClick={() => add(e)}
                  className="rounded-lg px-3 py-1 text-xs font-bold text-accent ring-[1.5px] ring-accent hover:bg-accent-soft disabled:text-muted disabled:ring-line disabled:hover:bg-transparent"
                >
                  {followed.has(e.id) ? t("등록됨", "Added") : t("등록", "Add")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** 뉴스 알림 대상 (엔티티 기반 interests). 관심 국가·종목(워치리스트)과 별개로 피드·알림을 만든다. */
export function NewsInterests() {
  const { t } = useApp();
  const me = useAccount();
  if (!me.signedIn) return null; // 로그인 전에는 위 관심 설정 칸이 로그인 안내를 보여준다
  return (
    <section aria-labelledby="news-interests" className="rounded-3xl bg-white p-5 shadow-card">
      <h2 id="news-interests" className="text-xl font-extrabold">{t("뉴스 알림 대상", "News alert topics")}</h2>
      <p className="mb-4 mt-1 text-xs text-muted">
        {t(
          "국가·기업·산업을 등록하면 직접·간접으로 연결된 소식을 근거와 함께 관심 피드와 알림으로 받습니다.",
          "Add countries, companies or industries to get directly and indirectly related stories, with evidence, in your feed and notifications.",
        )}
      </p>
      <Gate>
        <Suspense fallback={<StateBox kind="loading" title={t("불러오는 중", "Loading")} />}>
          <InterestsInner />
        </Suspense>
      </Gate>
    </section>
  );
}
