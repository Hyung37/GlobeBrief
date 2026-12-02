"use client";
// 둘러보기 화면의 재미 레이어 UI: 켜기/끄기 패널, 상태(출처·기준 시각·오류), 누른 항목 정보.
// 비행기는 구독자 전용 스위치를 따른다(지금은 임시 해제) — 켜져 있고 구독자가 아니면 잠금 표시와 안내만 보인다(자료는 받지 않는다).
import { useState } from "react";
import Link from "next/link";
import type { LayerId, LayerState, LayerToggles } from "./useGlobeLayers";
import { LAYER_KEYS } from "./useGlobeShortcuts";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";
import type { FlightsResponse } from "@/lib/layers/flights-service";
import type { ConflictsResponse } from "@/lib/layers/conflicts-service";
import { TIER_LABEL, TIER_STYLE, VIOLENCE_COLOR, VIOLENCE_LABEL } from "./conflictStyle";
import { LAYER_ACCENT, LayerGlyph, LockIcon } from "./globeToolbar";
import { satelliteGroupLabel } from "@/lib/layers/satellites";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { FLIGHTS_SUBSCRIBERS_ONLY } from "@/lib/auth/plan";
import { useApp } from "@/components/providers/AppProvider";
import { localeOf, type Translate } from "@/lib/i18n";
import type { Lang } from "@/lib/contracts/ai";

const when = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleString(localeOf(lang), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const time = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleTimeString(localeOf(lang), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** 갱신 주기 글자: 분으로 나누어떨어질 때만 분(900 → 15분), 아니면 초(90 → 90초) */
const every = (sec: number, t: Translate) =>
  sec >= 60 && sec % 60 === 0 ? t(`${sec / 60}분`, `${sec / 60} min`) : t(`${sec}초`, `${sec} s`);

/** 지진 피해 범위를 못 그린 이유(서버가 보낸 한국어 문장)를 영어 화면에서 바꿔 보여 준다 */
const ZONE_ERROR_EN: Record<string, string> = { "상세 자료 주소 없음": "no detail URL", "ShakeMap 없음": "no ShakeMap" };
const zoneErrorText = (message: string, lang: Lang) => (lang === "en" ? (ZONE_ERROR_EN[message] ?? message) : message);

const LAYERS: { id: LayerId; title: [string, string]; detail: [string, string]; subscriberOnly?: boolean }[] = [
  {
    id: "satellites",
    title: ["위성 (실시간 위치)", "Satellites (live position)"],
    detail: ["국제우주정거장·한국 위성 등 3D 모형 · CelesTrak", "3D models of the ISS, Korean satellites and more · CelesTrak"],
  },
  {
    id: "earthquakes",
    title: ["지진 (최근 7일)", "Earthquakes (past 7 days)"],
    detail: ["규모 4.5 이상 · 진앙에서 퍼지는 물결 · 피해 예상 범위 · USGS", "M4.5+ · ripples from the epicenter · expected damage area · USGS"],
  },
  {
    id: "flights",
    title: ["비행기 (실시간 위치)", "Flights (live position)"],
    detail: ["전 세계 하늘 위 비행기 · 진행 방향 표시 · OpenSky", "Aircraft in the air worldwide · heading shown · OpenSky"],
    subscriberOnly: FLIGHTS_SUBSCRIBERS_ONLY,
  },
  {
    id: "conflicts",
    title: ["분쟁·폭력", "Conflict & violence"],
    detail: [
      "UCDP · 나라 색 = 한 해 사망자 규모 · 점 = 최근 90일 사건(종류별 색)",
      "UCDP · country color = deaths in a year · dots = events in the last 90 days (colored by type)",
    ],
  },
];

/** 구독자가 아닐 때 비행기 줄을 누르면 보이는 안내 */
function SubscriberNotice({ signedIn }: { signedIn: boolean }) {
  const { t } = useApp();
  return (
    <p role="note" className="mt-1 rounded-lg bg-white/10 px-2.5 py-2 text-[11px] leading-relaxed text-white/85">
      {t("비행기 실시간 위치는 ", "Live flight positions are ")}
      <b>{t("구독자 전용", "for subscribers only")}</b>
      {t("입니다.", ".")}{" "}
      {PUBLIC_DATA_MODE === "demo" ? (
        t("시연 모드에는 로그인·구독이 없습니다.", "Demo mode has no login or subscription.")
      ) : signedIn ? (
        t("지금 계정은 일반 요금제입니다. 구독 신청은 준비 중입니다.", "Your account is on the basic plan. Subscriptions are coming soon.")
      ) : (
        <>
          <Link href="/login" className="font-semibold text-sky-300 underline">
            {t("로그인", "Log in")}
          </Link>{" "}
          {t("후 구독 계정에서 볼 수 있습니다.", "with a subscriber account to see them.")}
        </>
      )}
    </p>
  );
}

/**
 * 켜기/끄기 스위치: 진짜 체크박스(키보드·화면 읽기·단축키 안내 그대로)를 스위치 모양으로 그린다.
 * 켜지면 그 레이어 색, 손잡이는 흰 원(배경 그림)이 오른쪽으로
 */
function Switch({ checked, onChange, accent = "#38bdf8", keyshortcuts }: { checked: boolean; onChange(v: boolean): void; accent?: string; keyshortcuts?: string }) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-keyshortcuts={keyshortcuts}
      className="mt-1 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full ring-1 ring-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
      style={{
        backgroundColor: checked ? accent : "rgba(255, 255, 255, 0.18)",
        backgroundImage: "radial-gradient(circle, #fff 0 7px, transparent 7.5px)",
        backgroundRepeat: "no-repeat",
        backgroundSize: "20px 20px",
        backgroundPosition: checked ? "right center" : "left center",
        transition: "background-color .15s, background-position .15s",
      }}
    />
  );
}

/** 패널 줄 앞 아이콘 칸 (레이어 색 바탕) */
function GlyphTile({ id, dim = false }: { id: LayerId; dim?: boolean }) {
  return (
    <span
      aria-hidden
      className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg"
      style={{ background: dim ? "rgba(255,255,255,.08)" : `${LAYER_ACCENT[id]}26`, color: dim ? "rgba(255,255,255,.55)" : LAYER_ACCENT[id] }}
    >
      <LayerGlyph id={id} />
    </span>
  );
}

export function LayerPanel({
  on,
  onToggle,
  onClose,
  flightsAllowed,
  signedIn,
  only,
  autoRotate,
}: {
  on: LayerToggles;
  onToggle(id: LayerId, v: boolean): void;
  onClose(): void;
  /** 이 레이어만 보인다 (비회원 둘러보기: 위성·지진만) */
  only?: LayerId[];
  /** 비행기 레이어를 열어 줄지 (구독자 전용이 켜져 있고 구독자가 아니면 잠금 표시) */
  flightsAllowed: boolean;
  signedIn: boolean;
  /** 둘러보기 설정: 들어가면 자동으로 돌지 (회원 둘러보기만) */
  autoRotate?: { on: boolean; onToggle(): void };
}) {
  const { t } = useApp();
  const [notice, setNotice] = useState(false);
  return (
    <div
      role="group"
      aria-label={t("지구본 레이어", "Globe layers")}
      className="absolute inset-x-3 bottom-3 z-20 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-2xl bg-space/90 p-3 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md sm:inset-x-auto sm:bottom-auto sm:left-16 sm:top-1/2 sm:z-10 sm:max-h-[calc(100dvh-7rem)] sm:w-80 sm:-translate-y-1/2 sm:bg-space/85"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold">{t("레이어", "Layers")}</p>
        <button onClick={onClose} aria-label={t("레이어 닫기", "Close layers")} className="grid h-7 w-7 place-items-center rounded-lg text-white/70 hover:bg-white/15">
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <ul className="space-y-1">
        {LAYERS.filter((l) => !only || only.includes(l.id)).map((l) =>
          l.subscriberOnly && !flightsAllowed ? (
            <li key={l.id}>
              <button
                type="button"
                aria-expanded={notice}
                onClick={() => setNotice((v) => !v)}
                className="flex w-full items-start gap-3 rounded-xl p-2 text-left hover:bg-white/10"
              >
                <GlyphTile id={l.id} dim />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white/80">
                    {t(...l.title)} · {t("구독자 전용", "Subscribers only")}
                  </span>
                  <span className="block text-[11px] text-white/55">{t(...l.detail)}</span>
                </span>
                <LockIcon className="mt-1.5 h-4 w-4 shrink-0 text-white/60" />
              </button>
              {notice && <SubscriberNotice signedIn={signedIn} />}
            </li>
          ) : (
          <li key={l.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/10">
              <GlyphTile id={l.id} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {t(...l.title)}
                  <kbd aria-hidden className="ml-1.5 rounded bg-white/15 px-1.5 py-px font-mono text-[10px] font-semibold text-white/80">{LAYER_KEYS[l.id].label}</kbd>
                </span>
                <span className="block text-[11px] text-white/75">{t(...l.detail)}</span>
              </span>
              <Switch checked={on[l.id]} onChange={(v) => onToggle(l.id, v)} accent={LAYER_ACCENT[l.id]} keyshortcuts={LAYER_KEYS[l.id].label} />
            </label>
          </li>
          ),
        )}
      </ul>
      {autoRotate && (
        <div className="mt-2 border-t border-white/15 pt-2">
          <p className="px-2 pb-1 text-[11px] font-bold text-white/70">{t("설정", "Settings")}</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/10">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("자동 회전", "Auto-rotate")}</span>
              <span className="block text-[11px] text-white/75">
                {t("둘러보기에 들어가면 천천히 돕니다. 지구본을 누르면 멈춥니다.", "Spins slowly when you enter explore. Stops when you click the globe.")}
              </span>
            </span>
            <Switch checked={autoRotate.on} onChange={() => autoRotate.onToggle()} />
          </label>
        </div>
      )}
    </div>
  );
}

/**
 * 둘러보기 오른쪽 아래: 누른 항목 카드 + 레이어 상태 (왼쪽 조작 버튼 열과 겹치지 않게).
 * 좁은 화면은 화면 폭이 모자라 오른쪽에 붙여도 거의 전체 폭이므로, 왼쪽 버튼 열 오른쪽(left-16)부터 시작한다.
 * 위쪽 안내 문구·나가기 버튼을 덮지 않게 높이를 제한하고, 넘치면 칸 안에서 스크롤한다.
 */
export const LAYER_INFO_STACK =
  "pointer-events-none absolute bottom-4 left-16 right-3 flex max-h-[calc(100%-8rem)] flex-col items-stretch justify-end gap-2 sm:left-auto sm:right-4 sm:max-h-[calc(100%-5.5rem)] sm:w-[28rem] sm:items-end";

const DETAIL_KEY = "globebrief.layerStatus.detail";
/** 상태 칸 펼침 여부 (브라우저에 기억, 기본은 접힘) */
function useStatusDetail(): [boolean, () => void] {
  const [detail, setDetail] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(DETAIL_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setDetail((v) => {
      try {
        window.localStorage.setItem(DETAIL_KEY, v ? "0" : "1");
      } catch {
        // 저장이 막힌 브라우저: 이번 화면에서만 기억
      }
      return !v;
    });
  return [detail, toggle];
}

function Line({ children, tone = "ok", icon }: { children: React.ReactNode; tone?: "ok" | "bad" | "muted"; icon?: LayerId }) {
  const color = tone === "bad" ? "text-red-300" : tone === "muted" ? "text-white/60" : "text-white";
  if (!icon) return <p className={`text-xs leading-relaxed ${color}`}>{children}</p>;
  return (
    <p className={`flex gap-1.5 text-xs leading-relaxed ${color}`}>
      <LayerGlyph id={icon} className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: LAYER_ACCENT[icon] }} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** 켜진 레이어마다 개수·출처·기준 시각 또는 오류를 보여준다 (실패를 감추지 않음) */
export function LayerStatus({
  on,
  quakes,
  satellites,
  flights,
  flightsAllowed,
  conflicts,
}: {
  on: LayerToggles;
  quakes: LayerState<EarthquakesResponse>;
  satellites: LayerState<SatellitesResponse>;
  flights: LayerState<FlightsResponse>;
  flightsAllowed: boolean;
  /** 분쟁·폭력 (회원 둘러보기만) */
  conflicts?: LayerState<ConflictsResponse>;
}) {
  const { t, lang } = useApp();
  const [detail, toggleDetail] = useStatusDetail();
  // 좁은 화면(휴대폰): 기본은 레이어마다 개수 한 칸만 보이는 요약 막대 — 펼친 칸은 지구본 아래쪽 절반을 가렸다 (2026-12-02)
  const [sheet, setSheet] = useState(false);
  const showFlights = on.flights && flightsAllowed;
  const showConflicts = on.conflicts && !!conflicts;
  if (!on.earthquakes && !on.satellites && !showFlights && !showConflicts) return null;
  const locale = localeOf(lang);
  /** 휴대폰 요약 막대에서는 숨기는 정상 줄 (오류 줄에는 붙이지 않는다 — 실패는 접혀 있어도 보인다) */
  const full = sheet ? "" : "max-sm:hidden";
  const chips: { id: LayerId; text: string }[] = [];
  const chip = (id: LayerId, label: string, value: string | null, error: string | null) => {
    if (!error) chips.push({ id, text: `${label} ${value ?? "…"}` });
  };
  if (on.earthquakes) chip("earthquakes", t("지진", "Quakes"), quakes.data ? t(`${quakes.data.items.length}건`, String(quakes.data.items.length)) : null, quakes.error);
  if (on.satellites) chip("satellites", t("위성", "Satellites"), satellites.data ? t(`${satellites.data.items.length}개`, String(satellites.data.items.length)) : null, satellites.error);
  if (showFlights) chip("flights", t("비행기", "Flights"), flights.data ? t(`${flights.data.items.length.toLocaleString(locale)}대`, flights.data.items.length.toLocaleString(locale)) : null, flights.error);
  if (showConflicts && conflicts)
    chip("conflicts", t("분쟁", "Conflict"), conflicts.data ? t(`${conflicts.data.countries.length}곳`, `${conflicts.data.countries.length} countries`) : null, conflicts.error);
  return (
    <div
      role="status"
      aria-label={t("레이어 상태", "Layer status")}
      className={`pointer-events-auto min-h-0 w-full shrink space-y-1.5 overflow-y-auto overscroll-contain rounded-2xl bg-space/80 ring-1 ring-white/15 backdrop-blur-md sm:max-h-[45dvh] sm:max-w-md sm:px-4 sm:py-3 ${
        sheet ? "max-h-[40dvh] px-3.5 py-3" : "max-h-[30dvh] px-3 py-2"
      }`}
    >
      {/* 휴대폰 요약 막대: 켜진 레이어마다 개수 한 칸 + (분쟁) 나라 색 범례. 오류 줄은 아래에 그대로 보인다 */}
      {!sheet && (
        <div className="sm:hidden">
          <div className="flex items-center gap-2">
            <ul aria-label={t("켜진 레이어 요약", "Layers on")} className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              {chips.map((c) => (
                <li key={c.id} className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white">
                  <LayerGlyph id={c.id} className="h-3.5 w-3.5 shrink-0" style={{ color: LAYER_ACCENT[c.id] }} />
                  {c.text}
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-expanded={false}
              onClick={() => setSheet(true)}
              className="shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-white/10"
            >
              {t("펼치기 ▴", "Expand ▴")}
            </button>
          </div>
          {showConflicts && conflicts?.data && <TierLegend countries={conflicts.data.countries} className="mt-1.5" />}
        </div>
      )}
      {/* 펼친 상태(넓은 화면은 항상): 레이어마다 핵심 한 줄 + 분쟁 범례, '자세히'를 누르면 설명까지. 오류는 접혀 있어도 항상 보인다 */}
      <div className={`flex items-center justify-between gap-3 ${full}`}>
        <p className="text-[11px] font-bold text-white/70">{t("레이어 정보", "Layer info")}</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-expanded={detail}
            onClick={toggleDetail}
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-white/10"
          >
            {detail ? t("간단히 ▴", "Less ▴") : t("자세히 ▾", "More ▾")}
          </button>
          <button
            type="button"
            aria-expanded
            onClick={() => setSheet(false)}
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white/75 hover:bg-white/10 sm:hidden"
          >
            {t("접기 ▾", "Collapse ▾")}
          </button>
        </div>
      </div>
      {on.earthquakes && (
        <div className={quakes.error || quakes.data?.zoneErrors.length ? "" : full}>
          {quakes.error ? (
            <Line tone="bad" icon="earthquakes">
              {t("지진 자료를 불러오지 못함", "Couldn't load earthquake data")} — {quakes.error}
            </Line>
          ) : quakes.data ? (
            <>
              <div className={full}>
              <Line icon="earthquakes">
                {t(
                  `지진 ${quakes.data.items.length}건 · ${quakes.data.feed} · USGS · ${when(quakes.data.generatedAt, lang)} 기준`,
                  `${quakes.data.items.length} earthquakes · M4.5+ · past 7 days · USGS · as of ${when(quakes.data.generatedAt, lang)}`,
                )}
              </Line>
              {detail && (
              <Line tone="muted">
                {t(
                  `물결·점 = 진앙(물결이 넓을수록 규모가 큼 — 분쟁 사건은 멈춘 점) · 원 = 피해 예상 범위 ${quakes.data.items.filter((q) => q.damage).length}건 (USGS ShakeMap 진도 VI 이상, 약한 피해가 시작되는 세기)`,
                  `Ripples & dot = epicenter (wider ripples = larger magnitude; conflict events are still dots) · circle = expected damage area, ${quakes.data.items.filter((q) => q.damage).length} shown (USGS ShakeMap intensity VI+, where light damage begins)`,
                )}
              </Line>
              )}
              </div>
              {quakes.data.zoneErrors.length > 0 && (
                <Line tone="bad">
                  {t(
                    `피해 범위를 못 그린 지진 ${quakes.data.zoneErrors.length}건: `,
                    `Couldn't draw the damage area for ${quakes.data.zoneErrors.length} earthquake(s): `,
                  )}
                  {quakes.data.zoneErrors.map((e) => `${e.place} (${zoneErrorText(e.message, lang)})`).join(", ")}
                </Line>
              )}
            </>
          ) : (
            <Line tone="muted">{t("지진 자료 불러오는 중…", "Loading earthquake data…")}</Line>
          )}
        </div>
      )}
      {on.satellites && (
        <div className={satellites.error || satellites.data?.errors.length ? "" : full}>
          {satellites.error ? (
            <Line tone="bad" icon="satellites">
              {t("위성 자료를 불러오지 못함", "Couldn't load satellite data")} — {satellites.error}
            </Line>
          ) : satellites.data ? (
            <>
              <div className={full}>
              <Line icon="satellites">
                {t(
                  `위성 ${satellites.data.items.length}개 · CelesTrak 궤도 자료(${when(satellites.data.fetchedAt, lang)} 받음) · 위치는 1초마다 계산`,
                  `${satellites.data.items.length} satellites · CelesTrak orbit data (fetched ${when(satellites.data.fetchedAt, lang)}) · position updated every second`,
                )}
              </Line>
              {detail && (
              <Line tone="muted">
                {t(
                  "모형은 실제 모양을 본떠 보이도록 크게 그림(크기 비율은 실제와 다름) · 주황 빛 = 한국 위성 · 정지궤도처럼 먼 위성은 표시 높이를 줄임",
                  "Models are enlarged to show their real shape (not to scale) · orange glow = Korean satellite · distant orbits such as geostationary are drawn lower",
                )}
              </Line>
              )}
              </div>
              {satellites.data.errors.length > 0 && (
                <Line tone="bad">
                  {t("일부 못 받음: ", "Some groups failed: ")}
                  {satellites.data.errors.map((e) => satelliteGroupLabel(e.group, lang)).join(", ")}
                </Line>
              )}
            </>
          ) : (
            <Line tone="muted">{t("위성 자료 불러오는 중…", "Loading satellite data…")}</Line>
          )}
        </div>
      )}
      {showFlights && (
        <div className={flights.error ? "" : full}>
          {flights.error ? (
            <Line tone="bad" icon="flights">
              {t("비행기 자료를 불러오지 못함", "Couldn't load flight data")} — {flights.error}
            </Line>
          ) : flights.data ? (
            <>
              <Line icon="flights">
                {t(
                  `비행기 ${flights.data.items.length.toLocaleString(locale)}대 · OpenSky Network(${flights.data.access === "account" ? "계정" : "익명 접속"}) · `,
                  `${flights.data.items.length.toLocaleString(locale)} flights · OpenSky Network (${flights.data.access === "account" ? "account" : "anonymous"}) · `,
                )}
                {t(
                  `${time(flights.data.time, lang)} 기준 · ${every(flights.data.refreshSec, t)}마다 새로 받음`,
                  `as of ${time(flights.data.time, lang)} · refreshed every ${every(flights.data.refreshSec, t)}`,
                )}
              </Line>
              {detail && (
              <Line tone="muted">
                {t(
                  "주황 기체(분쟁·폭력 레이어를 켜면 나라 색과 헷갈리지 않게 연한 파랑) · 그 사이 위치는 속도·방향으로 1초마다 예측해 움직임 · 땅 위 비행기와 5분 넘게 신호가 없는 비행기는 뺌 · 비행기를 누르면 편명·고도·속도",
                  "Orange aircraft (light blue while Conflict & violence is on, so they don't blend with country colors) · between updates, positions are projected every second from speed and heading · aircraft on the ground or silent for over 5 minutes are hidden · click a plane for callsign, altitude and speed",
                )}
              </Line>
              )}
            </>
          ) : (
            <Line tone="muted">{t("비행기 자료 불러오는 중…", "Loading flight data…")}</Line>
          )}
        </div>
      )}
      {showConflicts && conflicts && <ConflictStatus state={conflicts} detail={detail} full={full} />}
    </div>
  );
}

/** 분쟁 나라 색 범례: 단계 구간은 GlobeBrief가 정함, 사망자 추정은 UCDP. 휴대폰 요약 막대에도 같이 보인다 */
function TierLegend({ countries, className = "" }: { countries: ConflictsResponse["countries"]; className?: string }) {
  const { t } = useApp();
  const tiers = [1, 2, 3, 4] as const;
  const count = (tier: number) => countries.filter((c) => c.tier === tier).length;
  return (
    <ul aria-label={t("나라 색 범례", "Country color legend")} className={`flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/85 ${className}`}>
      {tiers.map((tier) => (
        <li key={tier} className="flex items-center gap-1">
          <span aria-hidden className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: TIER_STYLE[tier].swatch }} />
          {t(...TIER_LABEL[tier])} ({count(tier)})
        </li>
      ))}
    </ul>
  );
}

/** 분쟁·폭력: 기준·자료 시점·범례를 꼭 같이 보여 준다 (분류·사망자는 UCDP, 색 단계 구간만 GlobeBrief) */
function ConflictStatus({ state, detail, full }: { state: LayerState<ConflictsResponse>; detail: boolean; full: string }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const d = state.data;
  if (state.error)
    return (
      <Line tone="bad" icon="conflicts">
        {t("분쟁 자료를 불러오지 못함", "Couldn't load conflict data")} — {state.error}
      </Line>
    );
  if (!d)
    return (
      <div className={full}>
        <Line tone="muted">{t("분쟁 자료 불러오는 중…", "Loading conflict data…")}</Line>
      </div>
    );
  const deaths = d.events.deaths.toLocaleString(locale);
  const rough = d.events.countryLevel;
  // 휴대폰 요약 막대: 정상 줄은 숨기고 범례는 막대에 따로, 오류 줄(사건 지점·지도 번호)만 남긴다
  const hasErr = !!d.events.error || d.unmapped.length > 0;
  return (
    <div className={`space-y-1 ${hasErr ? "" : full}`}>
      <div className={`space-y-1 ${full}`}>
      <Line icon="conflicts">
        {t(
          `${d.year}년 조직적 폭력 사망 25명 이상 나라 ${d.countries.length}곳 · UCDP ${d.version}`,
          `${d.countries.length} countries with 25+ deaths in organized violence in ${d.year} · UCDP ${d.version}`,
        )}
      </Line>
      <TierLegend countries={d.countries} />
      </div>
      {d.events.error ? (
        <Line tone="bad">
          {t("최근 사건 지점을 불러오지 못함", "Couldn't load recent event sites")} — {d.events.error}
        </Line>
      ) : (
        <div className={`space-y-1 ${full}`}>
          {detail && (
          <Line>
            {d.events.to
              ? t(
                  `최근 사건 ${d.events.count.toLocaleString(locale)}건(사망 약 ${deaths}명) · ${d.events.from} ~ ${d.events.to} · UCDP GED 후보판`,
                  `${d.events.count.toLocaleString(locale)} recent events (about ${deaths} deaths) · ${d.events.from} – ${d.events.to} · UCDP GED Candidate`,
                )
              : t(`${d.events.from} 이후 받은 사건 기록 없음 · UCDP GED 후보판`, `No event records since ${d.events.from} · UCDP GED Candidate`)}
          </Line>
          )}
          {/* 점 색 범례: 종류는 UCDP 분류 */}
          <ul aria-label={t("점 색 범례", "Dot color legend")} className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/85">
            {(["state", "nonstate", "onesided"] as const).map((k) => (
              <li key={k} className="flex items-center gap-1">
                <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: VIOLENCE_COLOR[k] }} />
                {t(...VIOLENCE_LABEL[k])} {d.events.byType[k].count.toLocaleString(locale)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {detail && (
      <div className={`space-y-1 ${full}`}>
      {!d.events.error && rough.count > 0 && (
        <Line tone="muted">
          {t(
            `위치가 나라 단위로만 알려진 ${rough.count.toLocaleString(locale)}건(사망 약 ${rough.deaths.toLocaleString(locale)}명)은 점으로 그리지 않음`,
            `${rough.count.toLocaleString(locale)} events known only at country level (about ${rough.deaths.toLocaleString(locale)} deaths) are not drawn as dots`,
          )}
        </Line>
      )}
      <Line tone="muted">
        {t(
          "분쟁 종류·사망자는 UCDP 분류·추정치를 그대로 표시(나라를 고르지 않음), 색 단계 구간(25·100·1,000·10,000명)만 GlobeBrief가 정함 · 나라에 마우스를 올리거나 누르면 종류별 사망자와 분쟁 이름(UCDP 원문)",
          "Violence types and deaths are UCDP classifications and estimates shown as recorded (we don't pick countries); only the color bands (25 · 100 · 1,000 · 10,000) are set by GlobeBrief · hover or click a country for deaths by type and conflict names (UCDP original)",
        )}
      </Line>
      </div>
      )}
      {d.unmapped.length > 0 && (
        <Line tone="bad">
          {t(`지도에 칠하지 못한 나라 번호(Gleditsch–Ward): ${d.unmapped.join(", ")}`, `Country codes not on the map (Gleditsch–Ward): ${d.unmapped.join(", ")}`)}
        </Line>
      )}
    </div>
  );
}
