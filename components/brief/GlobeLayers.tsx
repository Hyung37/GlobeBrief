"use client";
// 둘러보기 화면의 재미 레이어 UI: 켜기/끄기 패널, 상태(출처·기준 시각·오류), 누른 항목 정보.
// 비행기는 구독자 전용 스위치를 따른다(지금은 임시 해제) — 켜져 있고 구독자가 아니면 잠금 표시와 안내만 보인다(자료는 받지 않는다).
import { useState } from "react";
import Link from "next/link";
import type { LayerPick } from "./BriefGlobe";
import type { LayerId, LayerState, LayerToggles } from "./useGlobeLayers";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";
import type { FlightsResponse } from "@/lib/layers/flights-service";
import { DAMAGE_MMI } from "@/lib/layers/earthquakes";
import { PUBLIC_DATA_MODE } from "@/lib/public-config";
import { FLIGHTS_SUBSCRIBERS_ONLY } from "@/lib/auth/plan";

const when = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const time = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** 갱신 주기 글자: 분으로 나누어떨어질 때만 분(900 → 15분), 아니면 초(90 → 90초) */
const every = (sec: number) => (sec >= 60 && sec % 60 === 0 ? `${sec / 60}분` : `${sec}초`);

const LAYERS: { id: LayerId; title: string; detail: string; icon: string; subscriberOnly?: boolean }[] = [
  { id: "satellites", title: "위성 (실시간 위치)", detail: "국제우주정거장·한국 위성 등 3D 모형 · CelesTrak", icon: "🛰" },
  { id: "earthquakes", title: "지진 (최근 7일)", detail: "규모 4.5 이상 · 진앙과 피해 예상 범위 · USGS", icon: "🔴" },
  { id: "flights", title: "비행기 (실시간 위치)", detail: "전 세계 하늘 위 비행기 · 진행 방향 표시 · OpenSky", icon: "✈", subscriberOnly: FLIGHTS_SUBSCRIBERS_ONLY },
];

/** 구독자가 아닐 때 비행기 줄을 누르면 보이는 안내 */
function SubscriberNotice({ signedIn }: { signedIn: boolean }) {
  return (
    <p role="note" className="mt-1 rounded-lg bg-white/10 px-2.5 py-2 text-[11px] leading-relaxed text-white/85">
      비행기 실시간 위치는 <b>구독자 전용</b>입니다.{" "}
      {PUBLIC_DATA_MODE === "demo" ? (
        "시연 모드에는 로그인·구독이 없습니다."
      ) : signedIn ? (
        "지금 계정은 일반 요금제입니다. 구독 신청은 준비 중입니다."
      ) : (
        <>
          <Link href="/login?next=%2F" className="font-semibold text-sky-300 underline">
            로그인
          </Link>{" "}
          후 구독 계정에서 볼 수 있습니다.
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
}: {
  on: LayerToggles;
  onToggle(id: LayerId, v: boolean): void;
  onClose(): void;
  /** 이 레이어만 보인다 (비회원 둘러보기: 위성·지진만) */
  only?: LayerId[];
  /** 비행기 레이어를 열어 줄지 (구독자 전용이 켜져 있고 구독자가 아니면 잠금 표시) */
  flightsAllowed: boolean;
  signedIn: boolean;
}) {
  const [notice, setNotice] = useState(false);
  return (
    <div
      data-rotation-control=""
      role="group"
      aria-label="지구본 레이어"
      className="absolute left-16 top-1/2 z-10 w-64 -translate-y-1/2 rounded-2xl bg-space/85 p-3 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold">레이어</p>
        <button onClick={onClose} aria-label="레이어 닫기" className="grid h-7 w-7 place-items-center rounded-lg text-white/70 hover:bg-white/15">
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
                    {l.title} · 구독자 전용
                  </span>
                  <span className="block text-[11px] text-white/55">{l.detail}</span>
                </span>
              </button>
              {notice && <SubscriberNotice signedIn={signedIn} />}
            </li>
          ) : (
          <li key={l.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/10">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-sky-400" checked={on[l.id]} onChange={(e) => onToggle(l.id, e.target.checked)} />
              <span>
                <span className="block text-sm font-semibold">
                  <span aria-hidden>{l.icon} </span>
                  {l.title}
                </span>
                <span className="block text-[11px] text-white/65">{l.detail}</span>
              </span>
            </label>
          </li>
          ),
        )}
      </ul>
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
}: {
  on: LayerToggles;
  quakes: LayerState<EarthquakesResponse>;
  satellites: LayerState<SatellitesResponse>;
  flights: LayerState<FlightsResponse>;
  flightsAllowed: boolean;
}) {
  const showFlights = on.flights && flightsAllowed;
  if (!on.earthquakes && !on.satellites && !showFlights) return null;
  return (
    <div data-rotation-control="" role="status" aria-label="레이어 상태" className="pointer-events-auto max-w-md space-y-1.5 rounded-2xl bg-space/75 px-4 py-3 ring-1 ring-white/15 backdrop-blur-md">
      {on.earthquakes && (
        <div>
          {quakes.error ? (
            <Line tone="bad">지진 자료를 불러오지 못함 — {quakes.error}</Line>
          ) : quakes.data ? (
            <>
              <Line>
                🔴 지진 {quakes.data.items.length}건 · {quakes.data.feed} · USGS · {when(quakes.data.generatedAt)} 기준
              </Line>
              <Line tone="muted">
                점 = 진앙(크기 = 규모) · 원 = 피해 예상 범위 {quakes.data.items.filter((q) => q.damage).length}건 (USGS ShakeMap 진도 VI 이상, 약한 피해가 시작되는 세기)
              </Line>
              {quakes.data.zoneErrors.length > 0 && (
                <Line tone="bad">피해 범위를 못 그린 지진 {quakes.data.zoneErrors.length}건: {quakes.data.zoneErrors.map((e) => `${e.place} (${e.message})`).join(", ")}</Line>
              )}
            </>
          ) : (
            <Line tone="muted">지진 자료 불러오는 중…</Line>
          )}
        </div>
      )}
      {on.satellites && (
        <div>
          {satellites.error ? (
            <Line tone="bad">위성 자료를 불러오지 못함 — {satellites.error}</Line>
          ) : satellites.data ? (
            <>
              <Line>
                🛰 위성 {satellites.data.items.length}개 · CelesTrak 궤도 자료({when(satellites.data.fetchedAt)} 받음) · 위치는 1초마다 계산
              </Line>
              <Line tone="muted">모형은 실제 모양을 본떠 보이도록 크게 그림(크기 비율은 실제와 다름) · 주황 빛 = 한국 위성 · 정지궤도처럼 먼 위성은 표시 높이를 줄임</Line>
              {satellites.data.errors.length > 0 && <Line tone="bad">일부 못 받음: {satellites.data.errors.map((e) => e.group).join(", ")}</Line>}
            </>
          ) : (
            <Line tone="muted">위성 자료 불러오는 중…</Line>
          )}
        </div>
      )}
      {showFlights && (
        <div>
          {flights.error ? (
            <Line tone="bad">비행기 자료를 불러오지 못함 — {flights.error}</Line>
          ) : flights.data ? (
            <>
              <Line>
                ✈ 비행기 {flights.data.items.length.toLocaleString()}대 · OpenSky Network({flights.data.access === "account" ? "계정" : "익명 접속"}) ·{" "}
                {time(flights.data.time)} 기준 · {every(flights.data.refreshSec)}마다 새로 받음
              </Line>
              <Line tone="muted">그 사이 위치는 속도·방향으로 1초마다 예측해 움직임 · 땅 위 비행기와 5분 넘게 신호가 없는 비행기는 뺌 · 비행기를 누르면 편명·고도·속도</Line>
            </>
          ) : (
            <Line tone="muted">비행기 자료 불러오는 중…</Line>
          )}
        </div>
      )}
    </div>
  );
}

/** 지구본에서 누른 지진·위성의 정보 */
export function LayerPickCard({ pick, onClose }: { pick: LayerPick; onClose(): void }) {
  return (
    <section data-rotation-control="" aria-label="선택한 레이어 정보" className="pointer-events-auto w-full max-w-sm rounded-2xl bg-space/90 p-4 text-white shadow-panel ring-1 ring-white/20 backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        {pick.kind === "quake" ? (
          <div>
            <p className="text-xs font-semibold text-red-300">지진 · USGS</p>
            <p className="mt-0.5 text-base font-bold">규모 {pick.quake.mag.toFixed(1)}</p>
            <p className="text-sm text-white/85">{pick.quake.place || "위치 정보 없음"}</p>
            <p className="mt-1 text-xs text-white/65">
              {when(pick.quake.time)} · 깊이 {pick.quake.depthKm.toFixed(0)}km
              {pick.quake.mmi != null && ` · 최대 진도 ${pick.quake.mmi.toFixed(1)}(추정)`}
            </p>
            <p className="mt-1 text-xs text-white/85">
              {pick.quake.damage
                ? `피해 예상 범위: 진앙에서 반경 약 ${Math.round(pick.quake.damage.radiusKm)}km (진도 VI 이상, USGS ShakeMap)`
                : (pick.quake.mmi ?? 0) >= DAMAGE_MMI
                  ? "피해 예상 범위: USGS ShakeMap을 받지 못해 표시하지 못함"
                  : "피해 예상 범위 없음 (추정 최대 진도 VI 미만)"}
            </p>
            <a href={pick.quake.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-sky-300 underline">
              USGS 상세 보기
            </a>
          </div>
        ) : pick.kind === "flight" ? (
          <div>
            <p className="text-xs font-semibold text-amber-300">비행기 · OpenSky Network</p>
            <p className="mt-0.5 text-base font-bold">{pick.flight.callsign ?? `편명 없음 (${pick.flight.id})`}</p>
            <p className="text-xs text-white/65">
              기체 등록 {pick.flight.country || "알 수 없음"} · 기체 번호 {pick.flight.id}
            </p>
            <p className="mt-1 text-sm text-white/85">
              고도 {pick.flight.altM == null ? "알 수 없음" : `${Math.round(pick.flight.altM).toLocaleString()}m`} · 속도{" "}
              {pick.flight.speedMs == null ? "알 수 없음" : `${Math.round(pick.flight.speedMs * 3.6).toLocaleString()}km/h`}
              {pick.flight.trackDeg != null && ` · 방향 ${Math.round(pick.flight.trackDeg)}°`}
            </p>
            <p className="text-xs text-white/65">
              위도 {pick.position.lat.toFixed(2)}° · 경도 {pick.position.lng.toFixed(2)}° (예측 위치, 마지막 수신 {time(new Date(pick.flight.at * 1000).toISOString())})
            </p>
          </div>
        ) : (
          <div>
            <p className="text-xs font-semibold text-sky-300">위성 · CelesTrak 궤도 자료로 계산</p>
            <p className="mt-0.5 text-base font-bold">{pick.satellite.label}</p>
            {pick.satellite.label !== pick.satellite.name && <p className="text-xs text-white/65">{pick.satellite.name}</p>}
            <p className="mt-1 text-sm text-white/85">
              고도 {Math.round(pick.position.altKm).toLocaleString()}km · 속도 {pick.position.speedKmS.toFixed(2)}km/s
            </p>
            <p className="text-xs text-white/65">
              위도 {pick.position.lat.toFixed(1)}° · 경도 {pick.position.lng.toFixed(1)}° (누른 순간)
            </p>
          </div>
        )}
        <button onClick={onClose} aria-label="정보 닫기" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/70 hover:bg-white/15">
          <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </section>
  );
}
