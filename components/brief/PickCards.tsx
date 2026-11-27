"use client";
// 지구본에서 누른 항목 카드 (둘러보기 오른쪽 아래, 2026-11-27).
// 공통 틀: 왼쪽 레이어 색 띠 + 레이어 아이콘 머리 + 닫기. 본문은 레이어마다 다르다:
// 지진 = 진도계(규모 눈금·깊이 단면·진도), 위성 = 궤도(높이 그림·바퀴 수, 1초마다 갱신), 비행기 = 탑승권(나침반 그루터기),
// 분쟁 = 나라 카드(단계·종류별 막대) / 사건 지점.
// 구분 기준은 출처 기관 것 그대로(lib/layers/pick-info.ts), 자료에 없는 것은 쓰지 않는다(비행기 출발·도착 공항 등).
import { useEffect, useState, type ReactNode } from "react";
import type { LayerPick } from "./BriefGlobe";
import type { LayerId } from "./useGlobeLayers";
import { VIOLENCE_COLOR, VIOLENCE_LABEL } from "./conflictStyle";
import { recentText, tierColors } from "./conflictCard";
import { LAYER_ACCENT, LayerGlyph } from "./globeToolbar";
import { Flag } from "../shared/Flag";
import { useApp } from "@/components/providers/AppProvider";
import { violenceBreakdown } from "@/lib/layers/conflicts";
import { countryName } from "@/lib/countries";
import { DAMAGE_MMI } from "@/lib/layers/earthquakes";
import { isKoreanSatellite, satelliteLabel, satPosition, type SatPosition } from "@/lib/layers/satellites";
import {
  airlineOf,
  compass16,
  DAMAGE_LABEL,
  DEPTH_LABEL,
  depthClass,
  feetFromM,
  flightCountryCode,
  GEO_ALT_KM,
  knotsFromMs,
  MAG_SCALE,
  MAGNITUDE_COLOR,
  MAGNITUDE_LABEL,
  magnitudeClass,
  MAX_CRUISE_ALT_M,
  MAX_QUAKE_DEPTH_KM,
  mmiInfo,
  ORBIT_LABEL,
  orbitClass,
  orbitOf,
  SATELLITE_KIND_LABEL,
  satelliteKind,
  SHAKING_LABEL,
} from "@/lib/layers/pick-info";
import { localeOf, type Translate } from "@/lib/i18n";
import type { Lang } from "@/lib/contracts/ai";

const when = (ms: number, lang: Lang) =>
  new Date(ms).toLocaleString(localeOf(lang), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** "3시간 전" (표시 언어의 상대 시각) */
function ago(ms: number, now: number, lang: Lang): string {
  const sec = Math.round((ms - now) / 1000);
  const fmt = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: "auto" });
  const abs = Math.abs(sec);
  if (abs < 60) return fmt.format(sec, "second");
  if (abs < 3600) return fmt.format(Math.round(sec / 60), "minute");
  if (abs < 86400) return fmt.format(Math.round(sec / 3600), "hour");
  return fmt.format(Math.round(sec / 86400), "day");
}

/** 1초마다 바뀌는 지금 시각 (카드를 연 동안만) */
function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

const pct = (v: number, min: number, max: number) => `${(Math.min(Math.max((v - min) / (max - min), 0), 1) * 100).toFixed(1)}%`;
const latLng = (lat: number, lng: number, digits = 1) =>
  `${Math.abs(lat).toFixed(digits)}°${lat >= 0 ? "N" : "S"} ${Math.abs(lng).toFixed(digits)}°${lng >= 0 ? "E" : "W"}`;

function CloseButton({ onClose }: { onClose(): void }) {
  const { t } = useApp();
  return (
    <button onClick={onClose} aria-label={t("정보 닫기", "Close info")} className="absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-lg text-white/70 hover:bg-white/15">
      <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

/** 카드 머리: 레이어 아이콘 칸 + 출처 */
function Head({ layer, children, extra }: { layer: LayerId; children: ReactNode; extra?: ReactNode }) {
  return (
    <p className="flex items-center gap-2 pr-8 text-[11px] font-semibold text-white/75">
      <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-md" style={{ background: `${LAYER_ACCENT[layer]}26`, color: LAYER_ACCENT[layer] }}>
        <LayerGlyph id={layer} className="h-3.5 w-3.5" />
      </span>
      <span>{children}</span>
      {extra}
    </p>
  );
}

const frame = "pointer-events-auto relative max-h-[45dvh] w-full shrink-0 overflow-y-auto overscroll-contain rounded-2xl bg-space/90 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md sm:max-w-sm";

/** 지구본에서 누른 레이어 항목 카드 */
export function LayerPickCard({ pick, onClose }: { pick: LayerPick; onClose(): void }) {
  const { t } = useApp();
  const accent =
    pick.kind === "conflictCountry"
      ? tierColors(pick.violence.tier).swatch
      : pick.kind === "conflict"
        ? VIOLENCE_COLOR[pick.point.violence]
        : pick.kind === "quake"
          ? MAGNITUDE_COLOR[magnitudeClass(pick.quake.mag)]
          : pick.kind === "satellite"
            ? LAYER_ACCENT.satellites
            : LAYER_ACCENT.flights;
  return (
    <section aria-label={t("선택한 레이어 정보", "Selected layer item")} className={`${frame} ${pick.kind === "flight" ? "" : "p-4"}`} style={{ borderLeft: `4px solid ${accent}` }}>
      {pick.kind === "conflictCountry" ? (
        <ConflictCountryCard pick={pick} />
      ) : pick.kind === "conflict" ? (
        <ConflictPointCard pick={pick} />
      ) : pick.kind === "quake" ? (
        <QuakeCard pick={pick} />
      ) : pick.kind === "satellite" ? (
        <SatelliteCard key={pick.satellite.norad} pick={pick} />
      ) : (
        <FlightCard pick={pick} />
      )}
      <CloseButton onClose={onClose} />
    </section>
  );
}

// ── 지진: 진도계 ──

function QuakeCard({ pick }: { pick: Extract<LayerPick, { kind: "quake" }> }) {
  const { t, lang } = useApp();
  const now = useNow(30_000);
  const q = pick.quake;
  const mc = magnitudeClass(q.mag);
  const dc = depthClass(q.depthKm);
  const mmi = q.mmi != null ? mmiInfo(q.mmi) : null;
  const at = new Date(q.time).getTime();
  const ticks = [5, 6, 7, 8, 9];
  const dark = mc === "light" || mc === "moderate";
  return (
    <div>
      <Head layer="earthquakes">{t("지진 · USGS", "Earthquake · USGS")}</Head>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <p className="text-3xl font-extrabold tabular-nums leading-none">M {q.mag.toFixed(1)}</p>
        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: MAGNITUDE_COLOR[mc], color: dark ? "#1c1917" : "#fff" }}>
          {t(...MAGNITUDE_LABEL[mc])}
        </span>
        <span className="text-xs text-white/65" title={when(at, lang)}>
          {ago(at, now, lang)}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-white/90">{q.place || t("위치 정보 없음", "No location info")}</p>

      {/* 규모 눈금 4.5~9 */}
      <div className="mt-3" aria-label={t(`규모 눈금: ${q.mag.toFixed(1)}`, `Magnitude scale: ${q.mag.toFixed(1)}`)} role="img">
        <div className="relative h-2 rounded-full" style={{ background: "linear-gradient(90deg,#fbbf24,#fb923c 25%,#f87171 45%,#dc2626 70%,#7f1d1d)" }}>
          <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-space shadow" style={{ left: pct(q.mag, MAG_SCALE.min, MAG_SCALE.max) }} />
        </div>
        <div className="relative mt-1 h-3 text-[10px] text-white/55">
          {ticks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m, MAG_SCALE.min, MAG_SCALE.max) }}>
              {m}
            </span>
          ))}
        </div>
        <p className="mt-0.5 text-[10.5px] text-white/55">{t("규모가 1 크면 에너지는 약 32배", "Each step of 1 in magnitude ≈ 32× the energy")}</p>
      </div>

      {/* 깊이 단면: 얕은 0–70 · 중간 70–300 · 깊은 300–700km */}
      <div className="mt-3">
        <p className="flex justify-between text-xs">
          <span className="text-white/70">{t("진원 깊이", "Depth")}</span>
          <span className="font-semibold">
            {t(`${q.depthKm.toFixed(0)}km`, `${q.depthKm.toFixed(0)} km`)} · {t(...DEPTH_LABEL[dc])}
          </span>
        </p>
        <div aria-hidden className="relative mt-1 flex h-2 overflow-hidden rounded-full">
          <span className="h-full bg-red-400/70" style={{ width: pct(70, 0, MAX_QUAKE_DEPTH_KM) }} />
          <span className="h-full bg-orange-300/40" style={{ width: pct(230, 0, MAX_QUAKE_DEPTH_KM) }} />
          <span className="h-full flex-1 bg-white/15" />
          <span className="absolute top-0 h-full w-1 -translate-x-1/2 rounded bg-white" style={{ left: pct(q.depthKm, 0, MAX_QUAKE_DEPTH_KM) }} />
        </div>
        <p className="mt-0.5 text-[10.5px] text-white/55">{t("지표 0km → 700km · 얕을수록 땅이 크게 흔들립니다", "Surface 0 km → 700 km · shallower quakes shake the ground harder")}</p>
      </div>

      {/* 최대 진도 */}
      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-white/70">{t("최대 진도(추정)", "Max intensity (est.)")}</span>
        {mmi ? (
          <>
            <span className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono font-bold">{mmi.roman}</span>
            <span className="font-semibold">{t(...SHAKING_LABEL[mmi.shaking])}</span>
            <span className="text-white/65">— {t(...DAMAGE_LABEL[mmi.damage])}</span>
          </>
        ) : (
          <span className="text-white/65">{t("USGS 추정 없음", "No USGS estimate")}</span>
        )}
      </p>
      <p className="mt-1 text-xs text-white/80">
        {q.damage
          ? t(`피해 예상 범위: 진앙에서 반경 약 ${Math.round(q.damage.radiusKm)}km (진도 VI 이상, USGS ShakeMap)`, `Expected damage area: about ${Math.round(q.damage.radiusKm)} km around the epicenter (intensity VI+, USGS ShakeMap)`)
          : (q.mmi ?? 0) >= DAMAGE_MMI
            ? t("피해 예상 범위: USGS ShakeMap을 받지 못해 표시하지 못함", "Expected damage area: not shown because the USGS ShakeMap couldn't be loaded")
            : t("피해 예상 범위 없음 (추정 최대 진도 VI 미만)", "No expected damage area (estimated max intensity below VI)")}
      </p>
      <a href={q.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-300 underline">
        {t("USGS 상세 보기", "View details on USGS")}
      </a>
    </div>
  );
}

// ── 위성: 궤도 ──

/** 지구와 궤도 높이 그림 (높이는 로그 비율 — 정지궤도까지 한 그림에) */
function OrbitSketch({ altKm, lng }: { altKm: number; lng: number }) {
  const earth = 12;
  // 저궤도도 지구와 떨어져 보이게 최소 간격 7 + 로그 비율
  const r = earth + 7 + 18 * Math.min(1, Math.log10(1 + altKm / 400) / Math.log10(1 + GEO_ALT_KM / 400));
  const a = ((lng - 90) * Math.PI) / 180;
  return (
    <svg aria-hidden viewBox="0 0 80 80" className="h-20 w-20 shrink-0">
      <defs>
        <radialGradient id="pick-earth" cx="40%" cy="35%">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0c4a6e" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r={r} fill="none" stroke="#38bdf8" strokeOpacity=".55" strokeDasharray="2 2.5" />
      <circle cx="40" cy="40" r={earth} fill="url(#pick-earth)" />
      <circle cx={40 + r * Math.cos(a)} cy={40 + r * Math.sin(a)} r="3" fill="#fff" stroke="#38bdf8" strokeWidth="1.5" />
    </svg>
  );
}

function SatelliteCard({ pick }: { pick: Extract<LayerPick, { kind: "satellite" }> }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const s = pick.satellite;
  // 카드를 연 동안 1초마다 다시 계산 (지구본 위성과 같은 계산)
  const [pos, setPos] = useState<SatPosition>(pick.position);
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = satPosition(s, new Date());
      if (p) setPos(p);
    }, 1000);
    return () => window.clearInterval(id);
  }, [s]);
  // 서버가 보낸 이름표는 한국어 — 영어 화면은 원래 이름에서 다시 만든다
  const name = lang === "en" ? satelliteLabel(s.name, lang) : s.label;
  const kind = satelliteKind(s.name);
  const orbit = orbitOf(s.line2);
  const oc = orbitClass(pos.altKm);
  return (
    <div>
      <Head
        layer="satellites"
        extra={
          <span className="ml-auto flex items-center gap-1 text-[10.5px] font-semibold text-emerald-300">
            <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
            {t("실시간", "Live")}
          </span>
        }
      >
        {t("위성 · CelesTrak 궤도 자료로 계산", "Satellite · computed from CelesTrak orbits")}
      </Head>
      <p className="mt-2 text-lg font-extrabold leading-tight">{name}</p>
      {name !== s.name && <p className="text-[11px] text-white/55">{s.name}</p>}
      <p className="mt-1 flex flex-wrap gap-1 text-[10.5px] font-bold">
        {kind && <span className="rounded-full bg-sky-400/20 px-2 py-0.5 text-sky-200">{t(...SATELLITE_KIND_LABEL[kind])}</span>}
        {isKoreanSatellite(s.name) && <span className="rounded-full bg-orange-400/25 px-2 py-0.5 text-orange-200">{t("한국 위성", "Korean satellite")}</span>}
      </p>
      <div className="mt-2 flex items-center gap-3">
        <OrbitSketch altKm={pos.altKm} lng={pos.lng} />
        <div className="min-w-0">
          <p className="text-2xl font-extrabold tabular-nums leading-none">
            {Math.round(pos.altKm).toLocaleString(locale)}
            <span className="ml-0.5 text-sm font-bold text-white/70">km</span>
          </p>
          <p className="mt-0.5 text-xs font-semibold text-sky-200">
            {t("고도", "Altitude")} · {t(...ORBIT_LABEL[oc])}
          </p>
          <p className="mt-1.5 text-xs tabular-nums text-white/85">
            {t(`초속 ${pos.speedKmS.toFixed(2)}km`, `${pos.speedKmS.toFixed(2)} km/s`)}
            <span className="text-white/55">
              {t(` (시속 약 ${Math.round(pos.speedKmS * 3600).toLocaleString(locale)}km)`, ` (about ${Math.round(pos.speedKmS * 3600).toLocaleString(locale)} km/h)`)}
            </span>
          </p>
        </div>
      </div>
      {orbit && (
        <ul className="mt-2 grid grid-cols-3 gap-1.5 text-center">
          {[
            [t("한 바퀴", "One orbit"), t(`${Math.round(orbit.periodMin).toLocaleString(locale)}분`, `${Math.round(orbit.periodMin).toLocaleString(locale)} min`)],
            [t("하루", "Per day"), t(`${orbit.revsPerDay.toFixed(1)}바퀴`, `${orbit.revsPerDay.toFixed(1)} orbits`)],
            [t("궤도 기울기", "Inclination"), `${orbit.inclinationDeg.toFixed(1)}°`],
          ].map(([k, v]) => (
            <li key={k} className="rounded-lg bg-white/[.07] px-1.5 py-1.5">
              <p className="text-[10px] text-white/55">{k}</p>
              <p className="text-xs font-bold tabular-nums">{v}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] tabular-nums text-white/65">
        {t("지금 위치", "Now over")} {latLng(pos.lat, pos.lng)}
      </p>
    </div>
  );
}

// ── 비행기: 탑승권 ──

function FlightCard({ pick }: { pick: Extract<LayerPick, { kind: "flight" }> }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const now = useNow(1000);
  const f = pick.flight;
  const airline = airlineOf(f.callsign);
  const cc = flightCountryCode(f.country);
  const unknown = t("알 수 없음", "unknown");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem]">
      <div className="p-4 pr-3">
        <Head layer="flights">{t("비행기 · OpenSky Network", "Flight · OpenSky Network")}</Head>
        <p className="mt-2 font-mono text-2xl font-extrabold tracking-wider">{f.callsign?.trim() || t("편명 없음", "No callsign")}</p>
        <p className="text-xs font-semibold text-amber-200">
          {airline ? (airline.ko ? (lang === "en" ? airline.en : airline.ko) : t(`항공사 코드 ${airline.code}`, `Airline code ${airline.code}`)) : t("항공사 편명이 아님", "Not an airline callsign")}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-white/70">
          {cc && <Flag code={cc} className="h-3 w-[18px] shrink-0 rounded-[2px]" lang={lang} />}
          {t("기체 등록", "Registered in")} {cc ? countryName(cc, lang) : f.country || unknown}
          <span className="text-white/45">· {f.id}</span>
        </p>
        <div aria-hidden className="my-3 border-t border-dashed border-white/25" />
        <p className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-white/70">{t("고도", "Altitude")}</span>
          <span className="font-bold tabular-nums">
            {f.altM == null ? unknown : `${Math.round(f.altM).toLocaleString(locale)}m`}
            {f.altM != null && <span className="ml-1 font-semibold text-white/55">{(Math.round(feetFromM(f.altM) / 100) * 100).toLocaleString(locale)}ft</span>}
          </span>
        </p>
        {f.altM != null && (
          <div aria-hidden className="mt-1 flex gap-0.5">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className="h-1.5 flex-1 rounded-sm" style={{ background: i < Math.round((f.altM! / MAX_CRUISE_ALT_M) * 6) ? LAYER_ACCENT.flights : "rgba(255,255,255,.15)" }} />
            ))}
          </div>
        )}
        <p className="mt-2 flex items-baseline justify-between gap-2 text-xs">
          <span className="text-white/70">{t("속도", "Speed")}</span>
          <span className="font-bold tabular-nums">
            {f.speedMs == null ? unknown : `${Math.round(f.speedMs * 3.6).toLocaleString(locale)}km/h`}
            {f.speedMs != null && <span className="ml-1 font-semibold text-white/55">{Math.round(knotsFromMs(f.speedMs)).toLocaleString(locale)}kt</span>}
          </span>
        </p>
        <p className="mt-2 flex items-baseline justify-between gap-2 text-xs">
          <span className="text-white/70">{t("마지막 신호", "Last signal")}</span>
          <span className="font-semibold tabular-nums">{ago(f.at * 1000, now, lang)}</span>
        </p>
        <p className="mt-2 text-[10.5px] tabular-nums text-white/50">
          {latLng(pick.position.lat, pick.position.lng, 2)} · {t("예측 위치(누른 순간)", "projected (when clicked)")}
        </p>
      </div>
      {/* 그루터기: 진행 방향 나침반 */}
      <div className="relative flex flex-col items-center justify-center gap-1 border-l border-dashed border-white/25 px-2 pb-4 pt-10">
        <span aria-hidden className="absolute -left-2 -top-2 h-4 w-4 rounded-full bg-space" />
        <span aria-hidden className="absolute -bottom-2 -left-2 h-4 w-4 rounded-full bg-space" />
        {f.trackDeg != null ? (
          <>
            <svg aria-hidden viewBox="0 0 48 48" className="h-14 w-14">
              <circle cx="24" cy="24" r="21" fill="none" stroke="rgba(255,255,255,.25)" />
              <text x="24" y="9" textAnchor="middle" fontSize="6" fill="rgba(255,255,255,.6)">N</text>
              <g transform={`rotate(${f.trackDeg} 24 24)`}>
                <path d="M24 10l5 16h-10z" fill={LAYER_ACCENT.flights} />
                <path d="M24 38l-3-12h6z" fill="rgba(255,255,255,.35)" />
              </g>
            </svg>
            <p className="text-sm font-bold">{compass16(f.trackDeg, lang)}</p>
            <p className="text-[10.5px] tabular-nums text-white/60">{Math.round(f.trackDeg)}°</p>
          </>
        ) : (
          <p className="text-center text-[10.5px] text-white/60">{t("방향 정보 없음", "No heading")}</p>
        )}
      </div>
    </div>
  );
}

// ── 분쟁 ──

function ConflictPointCard({ pick }: { pick: Extract<LayerPick, { kind: "conflict" }> }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const p = pick.point;
  return (
    <div>
      <Head layer="conflicts">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: VIOLENCE_COLOR[p.violence] }} />
          {t(...VIOLENCE_LABEL[p.violence])} · {t("UCDP GED 후보판", "UCDP GED Candidate")}
        </span>
      </Head>
      <p className="mt-2 text-base font-bold">{p.conflictNames.join(" / ") || t("분쟁 이름 없음", "Unnamed conflict")}</p>
      <p className="mt-1 text-sm text-white/85">
        {t(`사건 ${p.events.toLocaleString(locale)}건 · 사망 약 ${p.deaths.toLocaleString(locale)}명 (UCDP 추정치)`, `${p.events.toLocaleString(locale)} events · about ${p.deaths.toLocaleString(locale)} deaths (UCDP estimate)`)}
      </p>
      <p className="text-xs text-white/65">
        {t(
          `마지막 사건 ${p.lastDate} · 위도 ${p.lat.toFixed(1)}° · 경도 ${p.lng.toFixed(1)}° 부근(1° 칸으로 묶음)`,
          `Last event ${p.lastDate} · around lat ${p.lat.toFixed(1)}°, lon ${p.lng.toFixed(1)}° (grouped in 1° cells)`,
        )}
      </p>
      <UcdpLink t={t} />
    </div>
  );
}

const UcdpLink = ({ t }: { t: Translate }) => (
  <a href="https://ucdp.uu.se/" target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-300 underline">
    {t("UCDP 자료 보기", "View UCDP data")}
  </a>
);

/** 분쟁 나라 카드 (누르면 고정) — 지구본 말풍선(conflictCard.ts)과 같은 모양·같은 자료 */
function ConflictCountryCard({ pick }: { pick: Extract<LayerPick, { kind: "conflictCountry" }> }) {
  const { t, lang } = useApp();
  const locale = localeOf(lang);
  const v = pick.violence;
  const c = tierColors(v.tier);
  const rows = violenceBreakdown(v);
  const recent = recentText(pick.recent, lang);
  return (
    <div className="min-w-0">
      <Head layer="conflicts">{t("분쟁·폭력 · UCDP", "Conflict & violence · UCDP")}</Head>
      <p className="mt-2 flex items-center gap-2 text-base font-bold">
        <Flag code={pick.code} className="h-4 w-6 shrink-0 rounded-sm" lang={lang} />
        {countryName(pick.code, lang)}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full px-2 py-px font-bold" style={{ background: c.swatch, color: c.text, boxShadow: `0 0 0 1px ${c.ring}` }}>
          {t(...c.label)}
        </span>
        <span className="text-white/65">{t(`${pick.year}년 · UCDP`, `${pick.year} · UCDP`)}</span>
      </p>
      <p className="mt-2 text-xl font-extrabold tabular-nums">{t(`약 ${v.deaths.total.toLocaleString(locale)}명`, `~${v.deaths.total.toLocaleString(locale)}`)}</p>
      <p className="text-[11px] text-white/65">{t("조직적 폭력 사망 (UCDP 추정치)", "deaths in organized violence (UCDP estimate)")}</p>
      {/* 종류별 비율 막대: 점 색과 같다 */}
      <div aria-hidden className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/10">
        {rows.map((r) => (
          <span key={r.type} className="block h-full" style={{ width: `${r.share * 100}%`, background: VIOLENCE_COLOR[r.type] }} />
        ))}
      </div>
      <ul className="mt-2 space-y-1.5 text-xs">
        {rows.map((r) => (
          <li key={r.type}>
            <div className="flex justify-between gap-3">
              <span>
                <span aria-hidden style={{ color: VIOLENCE_COLOR[r.type] }}>
                  ●
                </span>{" "}
                {t(...VIOLENCE_LABEL[r.type])}
              </span>
              <span className="whitespace-nowrap font-bold tabular-nums">
                {r.deaths.toLocaleString(locale)}
                {t("명", "")}
              </span>
            </div>
            {r.names.length > 0 && (
              <p className="pl-3.5 text-[11px] leading-snug text-white/60">
                {r.names.join(" / ")}
                {r.more > 0 && t(` 외 ${r.more}건`, ` +${r.more} more`)}
              </p>
            )}
          </li>
        ))}
      </ul>
      {recent && <p className="mt-2 border-t border-white/15 pt-2 text-[11px] text-white/80">{recent}</p>}
      <UcdpLink t={t} />
    </div>
  );
}
