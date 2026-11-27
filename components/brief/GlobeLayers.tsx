"use client";
// 둘러보기 화면의 재미 레이어 UI: 켜기/끄기 패널, 상태(출처·기준 시각·오류), 누른 항목 정보.
// 비행기는 구독자 전용 스위치를 따른다(지금은 임시 해제) — 켜져 있고 구독자가 아니면 잠금 표시와 안내만 보인다(자료는 받지 않는다).
import { useState } from "react";
import Link from "next/link";
import type { LayerPick } from "./BriefGlobe";
import type { LayerId, LayerState, LayerToggles } from "./useGlobeLayers";
import { LAYER_KEYS } from "./useGlobeShortcuts";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";
import type { FlightsResponse } from "@/lib/layers/flights-service";
import type { ConflictsResponse } from "@/lib/layers/conflicts-service";
import { TIER_LABEL, TIER_STYLE, VIOLENCE_COLOR, VIOLENCE_LABEL } from "./conflictStyle";
import { DAMAGE_MMI } from "@/lib/layers/earthquakes";
import { satelliteGroupLabel, satelliteLabel } from "@/lib/layers/satellites";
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

const LAYERS: { id: LayerId; title: [string, string]; detail: [string, string]; icon: string; subscriberOnly?: boolean }[] = [
  {
    id: "satellites",
    title: ["위성 (실시간 위치)", "Satellites (live position)"],
    detail: ["국제우주정거장·한국 위성 등 3D 모형 · CelesTrak", "3D models of the ISS, Korean satellites and more · CelesTrak"],
    icon: "🛰",
  },
  {
    id: "earthquakes",
    title: ["지진 (최근 7일)", "Earthquakes (past 7 days)"],
    detail: ["규모 4.5 이상 · 진앙과 피해 예상 범위 · USGS", "M4.5+ · epicenter and expected damage area · USGS"],
    icon: "🔴",
  },
  {
    id: "flights",
    title: ["비행기 (실시간 위치)", "Flights (live position)"],
    detail: ["전 세계 하늘 위 비행기 · 진행 방향 표시 · OpenSky", "Aircraft in the air worldwide · heading shown · OpenSky"],
    icon: "✈",
    subscriberOnly: FLIGHTS_SUBSCRIBERS_ONLY,
  },
  {
    id: "conflicts",
    title: ["분쟁·폭력", "Conflict & violence"],
    detail: [
      "UCDP · 나라 색 = 한 해 사망자 규모 · 점 = 최근 90일 사건(종류별 색)",
      "UCDP · country color = deaths in a year · dots = events in the last 90 days (colored by type)",
    ],
    icon: "⚔",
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
          <Link href="/login?next=%2F" className="font-semibold text-sky-300 underline">
            {t("로그인", "Log in")}
          </Link>{" "}
          {t("후 구독 계정에서 볼 수 있습니다.", "with a subscriber account to see them.")}
        </>
      )}
    </p>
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
      className="absolute inset-x-3 bottom-3 z-20 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-2xl bg-space/90 p-3 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md sm:inset-x-auto sm:bottom-auto sm:left-16 sm:top-1/2 sm:z-10 sm:w-64 sm:-translate-y-1/2 sm:bg-space/85"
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
                <span aria-hidden className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center text-xs">
                  🔒
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white/80">
                    <span aria-hidden>{l.icon} </span>
                    {t(...l.title)} · {t("구독자 전용", "Subscribers only")}
                  </span>
                  <span className="block text-[11px] text-white/55">{t(...l.detail)}</span>
                </span>
              </button>
              {notice && <SubscriberNotice signedIn={signedIn} />}
            </li>
          ) : (
          <li key={l.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/10">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-sky-400" aria-keyshortcuts={LAYER_KEYS[l.id].label} checked={on[l.id]} onChange={(e) => onToggle(l.id, e.target.checked)} />
              <span>
                <span className="block text-sm font-semibold">
                  <span aria-hidden>{l.icon} </span>
                  {t(...l.title)}
                  <kbd aria-hidden className="ml-1.5 rounded bg-white/15 px-1.5 py-px font-mono text-[10px] font-semibold text-white/80">{LAYER_KEYS[l.id].label}</kbd>
                </span>
                <span className="block text-[11px] text-white/75">{t(...l.detail)}</span>
              </span>
            </label>
          </li>
          ),
        )}
      </ul>
      {autoRotate && (
        <div className="mt-2 border-t border-white/15 pt-2">
          <p className="px-2 pb-1 text-[11px] font-bold text-white/70">{t("설정", "Settings")}</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/10">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-sky-400" checked={autoRotate.on} onChange={autoRotate.onToggle} />
            <span>
              <span className="block text-sm font-semibold">{t("자동 회전", "Auto-rotate")}</span>
              <span className="block text-[11px] text-white/75">
                {t("둘러보기에 들어가면 천천히 돕니다. 지구본을 누르면 멈춥니다.", "Spins slowly when you enter explore. Stops when you click the globe.")}
              </span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

function Line({ children, tone = "ok" }: { children: React.ReactNode; tone?: "ok" | "bad" | "muted" }) {
  const color = tone === "bad" ? "text-red-300" : tone === "muted" ? "text-white/60" : "text-white";
  return <p className={`text-xs leading-relaxed ${color}`}>{children}</p>;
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
  const showFlights = on.flights && flightsAllowed;
  const showConflicts = on.conflicts && !!conflicts;
  if (!on.earthquakes && !on.satellites && !showFlights && !showConflicts) return null;
  const locale = localeOf(lang);
  return (
    <div role="status" aria-label={t("레이어 상태", "Layer status")} className="pointer-events-auto max-w-md space-y-1.5 rounded-2xl bg-space/75 px-4 py-3 ring-1 ring-white/15 backdrop-blur-md">
      {on.earthquakes && (
        <div>
          {quakes.error ? (
            <Line tone="bad">
              {t("지진 자료를 불러오지 못함", "Couldn't load earthquake data")} — {quakes.error}
            </Line>
          ) : quakes.data ? (
            <>
              <Line>
                {t(
                  `🔴 지진 ${quakes.data.items.length}건 · ${quakes.data.feed} · USGS · ${when(quakes.data.generatedAt, lang)} 기준`,
                  `🔴 ${quakes.data.items.length} earthquakes · M4.5+ · past 7 days · USGS · as of ${when(quakes.data.generatedAt, lang)}`,
                )}
              </Line>
              <Line tone="muted">
                {t(
                  `점 = 진앙(크기 = 규모) · 원 = 피해 예상 범위 ${quakes.data.items.filter((q) => q.damage).length}건 (USGS ShakeMap 진도 VI 이상, 약한 피해가 시작되는 세기)`,
                  `Dot = epicenter (size = magnitude) · circle = expected damage area, ${quakes.data.items.filter((q) => q.damage).length} shown (USGS ShakeMap intensity VI+, where light damage begins)`,
                )}
              </Line>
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
        <div>
          {satellites.error ? (
            <Line tone="bad">
              {t("위성 자료를 불러오지 못함", "Couldn't load satellite data")} — {satellites.error}
            </Line>
          ) : satellites.data ? (
            <>
              <Line>
                {t(
                  `🛰 위성 ${satellites.data.items.length}개 · CelesTrak 궤도 자료(${when(satellites.data.fetchedAt, lang)} 받음) · 위치는 1초마다 계산`,
                  `🛰 ${satellites.data.items.length} satellites · CelesTrak orbit data (fetched ${when(satellites.data.fetchedAt, lang)}) · position updated every second`,
                )}
              </Line>
              <Line tone="muted">
                {t(
                  "모형은 실제 모양을 본떠 보이도록 크게 그림(크기 비율은 실제와 다름) · 주황 빛 = 한국 위성 · 정지궤도처럼 먼 위성은 표시 높이를 줄임",
                  "Models are enlarged to show their real shape (not to scale) · orange glow = Korean satellite · distant orbits such as geostationary are drawn lower",
                )}
              </Line>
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
        <div>
          {flights.error ? (
            <Line tone="bad">
              {t("비행기 자료를 불러오지 못함", "Couldn't load flight data")} — {flights.error}
            </Line>
          ) : flights.data ? (
            <>
              <Line>
                {t(
                  `✈ 비행기 ${flights.data.items.length.toLocaleString(locale)}대 · OpenSky Network(${flights.data.access === "account" ? "계정" : "익명 접속"}) · `,
                  `✈ ${flights.data.items.length.toLocaleString(locale)} flights · OpenSky Network (${flights.data.access === "account" ? "account" : "anonymous"}) · `,
                )}
                {t(
                  `${time(flights.data.time, lang)} 기준 · ${every(flights.data.refreshSec, t)}마다 새로 받음`,
                  `as of ${time(flights.data.time, lang)} · refreshed every ${every(flights.data.refreshSec, t)}`,
                )}
              </Line>
              <Line tone="muted">
                {t(
                  "그 사이 위치는 속도·방향으로 1초마다 예측해 움직임 · 땅 위 비행기와 5분 넘게 신호가 없는 비행기는 뺌 · 비행기를 누르면 편명·고도·속도",
                  "Between updates, positions are projected every second from speed and heading · aircraft on the ground or silent for over 5 minutes are hidden · click a plane for callsign, altitude and speed",
                )}
              </Line>
            </>
          ) : (
            <Line tone="muted">{t("비행기 자료 불러오는 중…", "Loading flight data…")}</Line>
          )}
        </div>
      )}
      {showConflicts && conflicts && <ConflictStatus state={conflicts} />}
    </div>
  );
}

/** 분쟁·폭력: 기준·자료 시점·범례를 꼭 같이 보여 준다 (분류·사망자는 UCDP, 색 단계 구간만 GlobeBrief) */
function ConflictStatus({ state }: { state: LayerState<ConflictsResponse> }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const d = state.data;
  if (state.error)
    return (
      <Line tone="bad">
        {t("분쟁 자료를 불러오지 못함", "Couldn't load conflict data")} — {state.error}
      </Line>
    );
  if (!d) return <Line tone="muted">{t("분쟁 자료 불러오는 중…", "Loading conflict data…")}</Line>;
  const deaths = d.events.deaths.toLocaleString(locale);
  const rough = d.events.countryLevel;
  const tiers = [1, 2, 3, 4] as const;
  const count = (tier: number) => d.countries.filter((c) => c.tier === tier).length;
  return (
    <div className="space-y-1">
      <Line>
        {t(
          `⚔ ${d.year}년 조직적 폭력 사망 25명 이상 나라 ${d.countries.length}곳 · UCDP ${d.version}`,
          `⚔ ${d.countries.length} countries with 25+ deaths in organized violence in ${d.year} · UCDP ${d.version}`,
        )}
      </Line>
      {/* 나라 색 범례: 단계 구간은 GlobeBrief가 정함, 사망자 추정은 UCDP */}
      <ul aria-label={t("나라 색 범례", "Country color legend")} className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/85">
        {tiers.map((tier) => (
          <li key={tier} className="flex items-center gap-1">
            <span aria-hidden className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: TIER_STYLE[tier].swatch }} />
            {t(...TIER_LABEL[tier])} ({count(tier)})
          </li>
        ))}
      </ul>
      {d.events.error ? (
        <Line tone="bad">
          {t("최근 사건 지점을 불러오지 못함", "Couldn't load recent event sites")} — {d.events.error}
        </Line>
      ) : (
        <>
          <Line>
            {d.events.to
              ? t(
                  `최근 사건 ${d.events.count.toLocaleString(locale)}건(사망 약 ${deaths}명) · ${d.events.from} ~ ${d.events.to} · UCDP GED 후보판`,
                  `${d.events.count.toLocaleString(locale)} recent events (about ${deaths} deaths) · ${d.events.from} – ${d.events.to} · UCDP GED Candidate`,
                )
              : t(`${d.events.from} 이후 받은 사건 기록 없음 · UCDP GED 후보판`, `No event records since ${d.events.from} · UCDP GED Candidate`)}
          </Line>
          {/* 점 색 범례: 종류는 UCDP 분류 */}
          <ul aria-label={t("점 색 범례", "Dot color legend")} className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/85">
            {(["state", "nonstate", "onesided"] as const).map((k) => (
              <li key={k} className="flex items-center gap-1">
                <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: VIOLENCE_COLOR[k] }} />
                {t(...VIOLENCE_LABEL[k])} {d.events.byType[k].count.toLocaleString(locale)}
              </li>
            ))}
          </ul>
        </>
      )}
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
          "분쟁 종류·사망자는 UCDP 분류·추정치를 그대로 표시(나라를 고르지 않음), 색 단계 구간(25·100·1,000·10,000명)만 GlobeBrief가 정함 · 나라에 마우스를 올리면 종류별 사망자와 분쟁 이름(UCDP 원문)",
          "Violence types and deaths are UCDP classifications and estimates shown as recorded (we don't pick countries); only the color bands (25 · 100 · 1,000 · 10,000) are set by GlobeBrief · hover a country for deaths by type and conflict names (UCDP original)",
        )}
      </Line>
      {d.unmapped.length > 0 && (
        <Line tone="bad">
          {t(`지도에 칠하지 못한 나라 번호(Gleditsch–Ward): ${d.unmapped.join(", ")}`, `Country codes not on the map (Gleditsch–Ward): ${d.unmapped.join(", ")}`)}
        </Line>
      )}
    </div>
  );
}

/** 지구본에서 누른 지진·위성의 정보 */
export function LayerPickCard({ pick, onClose }: { pick: LayerPick; onClose(): void }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const unknown = t("알 수 없음", "unknown");
  // 서버가 보낸 이름표는 한국어 — 영어 화면은 원래 이름에서 다시 만든다
  const satName = pick.kind === "satellite" ? (lang === "en" ? satelliteLabel(pick.satellite.name, lang) : pick.satellite.label) : "";
  return (
    <section aria-label={t("선택한 레이어 정보", "Selected layer item")} className="pointer-events-auto w-full max-w-sm rounded-2xl bg-space/90 p-4 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        {pick.kind === "quake" ? (
          <div>
            <p className="text-xs font-semibold text-red-300">{t("지진 · USGS", "Earthquake · USGS")}</p>
            <p className="mt-0.5 text-base font-bold">{t(`규모 ${pick.quake.mag.toFixed(1)}`, `Magnitude ${pick.quake.mag.toFixed(1)}`)}</p>
            <p className="text-sm text-white/85">{pick.quake.place || t("위치 정보 없음", "No location info")}</p>
            <p className="mt-1 text-xs text-white/65">
              {when(pick.quake.time, lang)} · {t(`깊이 ${pick.quake.depthKm.toFixed(0)}km`, `depth ${pick.quake.depthKm.toFixed(0)} km`)}
              {pick.quake.mmi != null && t(` · 최대 진도 ${pick.quake.mmi.toFixed(1)}(추정)`, ` · max intensity ${pick.quake.mmi.toFixed(1)} (est.)`)}
            </p>
            <p className="mt-1 text-xs text-white/85">
              {pick.quake.damage
                ? t(
                    `피해 예상 범위: 진앙에서 반경 약 ${Math.round(pick.quake.damage.radiusKm)}km (진도 VI 이상, USGS ShakeMap)`,
                    `Expected damage area: about ${Math.round(pick.quake.damage.radiusKm)} km around the epicenter (intensity VI+, USGS ShakeMap)`,
                  )
                : (pick.quake.mmi ?? 0) >= DAMAGE_MMI
                  ? t("피해 예상 범위: USGS ShakeMap을 받지 못해 표시하지 못함", "Expected damage area: not shown because the USGS ShakeMap couldn't be loaded")
                  : t("피해 예상 범위 없음 (추정 최대 진도 VI 미만)", "No expected damage area (estimated max intensity below VI)")}
            </p>
            <a href={pick.quake.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-300 underline">
              {t("USGS 상세 보기", "View details on USGS")}
            </a>
          </div>
        ) : pick.kind === "conflict" ? (
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: VIOLENCE_COLOR[pick.point.violence] }} />
              {t(...VIOLENCE_LABEL[pick.point.violence])} · {t("UCDP GED 후보판", "UCDP GED Candidate")}
            </p>
            <p className="mt-0.5 text-base font-bold">{pick.point.conflictNames.join(" / ") || t("분쟁 이름 없음", "Unnamed conflict")}</p>
            <p className="mt-1 text-sm text-white/85">
              {t(
                `사건 ${pick.point.events.toLocaleString(locale)}건 · 사망 약 ${pick.point.deaths.toLocaleString(locale)}명 (UCDP 추정치)`,
                `${pick.point.events.toLocaleString(locale)} events · about ${pick.point.deaths.toLocaleString(locale)} deaths (UCDP estimate)`,
              )}
            </p>
            <p className="text-xs text-white/65">
              {t(
                `마지막 사건 ${pick.point.lastDate} · 위도 ${pick.point.lat.toFixed(1)}° · 경도 ${pick.point.lng.toFixed(1)}° 부근(1° 칸으로 묶음)`,
                `Last event ${pick.point.lastDate} · around lat ${pick.point.lat.toFixed(1)}°, lon ${pick.point.lng.toFixed(1)}° (grouped in 1° cells)`,
              )}
            </p>
            <a href="https://ucdp.uu.se/" target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-300 underline">
              {t("UCDP 자료 보기", "View UCDP data")}
            </a>
          </div>
        ) : pick.kind === "flight" ? (
          <div>
            <p className="text-xs font-semibold text-amber-300">{t("비행기 · OpenSky Network", "Flight · OpenSky Network")}</p>
            <p className="mt-0.5 text-base font-bold">{pick.flight.callsign ?? t(`편명 없음 (${pick.flight.id})`, `No callsign (${pick.flight.id})`)}</p>
            <p className="text-xs text-white/65">
              {t("기체 등록", "Registered in")} {pick.flight.country || unknown} · {t("기체 번호", "ICAO address")} {pick.flight.id}
            </p>
            <p className="mt-1 text-sm text-white/85">
              {t("고도", "Altitude")} {pick.flight.altM == null ? unknown : `${Math.round(pick.flight.altM).toLocaleString(locale)}m`} · {t("속도", "speed")}{" "}
              {pick.flight.speedMs == null ? unknown : `${Math.round(pick.flight.speedMs * 3.6).toLocaleString(locale)}km/h`}
              {pick.flight.trackDeg != null && t(` · 방향 ${Math.round(pick.flight.trackDeg)}°`, ` · heading ${Math.round(pick.flight.trackDeg)}°`)}
            </p>
            <p className="text-xs text-white/65">
              {t(
                `위도 ${pick.position.lat.toFixed(2)}° · 경도 ${pick.position.lng.toFixed(2)}° (예측 위치, 마지막 수신 ${time(new Date(pick.flight.at * 1000).toISOString(), lang)})`,
                `Lat ${pick.position.lat.toFixed(2)}° · lon ${pick.position.lng.toFixed(2)}° (projected; last signal ${time(new Date(pick.flight.at * 1000).toISOString(), lang)})`,
              )}
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs font-semibold text-sky-300">{t("위성 · CelesTrak 궤도 자료로 계산", "Satellite · computed from CelesTrak orbit data")}</p>
            <p className="mt-0.5 text-base font-bold">{satName}</p>
            {satName !== pick.satellite.name && <p className="text-xs text-white/65">{pick.satellite.name}</p>}
            <p className="mt-1 text-sm text-white/85">
              {t(
                `고도 ${Math.round(pick.position.altKm).toLocaleString(locale)}km · 속도 ${pick.position.speedKmS.toFixed(2)}km/s`,
                `Altitude ${Math.round(pick.position.altKm).toLocaleString(locale)} km · speed ${pick.position.speedKmS.toFixed(2)} km/s`,
              )}
            </p>
            <p className="text-xs text-white/65">
              {t(
                `위도 ${pick.position.lat.toFixed(1)}° · 경도 ${pick.position.lng.toFixed(1)}° (누른 순간)`,
                `Lat ${pick.position.lat.toFixed(1)}° · lon ${pick.position.lng.toFixed(1)}° (when clicked)`,
              )}
            </p>
          </div>
        )}
        <button onClick={onClose} aria-label={t("정보 닫기", "Close info")} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/70 hover:bg-white/15">
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </section>
  );
}
