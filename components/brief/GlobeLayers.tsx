"use client";
// 둘러보기 화면의 재미 레이어 UI: 켜기/끄기 패널, 상태(출처·기준 시각·오류), 누른 항목 정보.
import type { LayerPick } from "./BriefGlobe";
import type { LayerId, LayerState, LayerToggles } from "./useGlobeLayers";
import type { EarthquakesResponse, SatellitesResponse } from "@/lib/layers/service";
import { DAMAGE_MMI } from "@/lib/layers/earthquakes";

const when = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const LAYERS: { id: LayerId; title: string; detail: string; icon: string }[] = [
  { id: "satellites", title: "위성 (실시간 위치)", detail: "국제우주정거장·한국 위성 등 3D 모형 · CelesTrak", icon: "🛰" },
  { id: "earthquakes", title: "지진 (최근 7일)", detail: "규모 4.5 이상 · 진앙과 피해 예상 범위 · USGS", icon: "🔴" },
];

export function LayerPanel({ on, onToggle, onClose }: { on: LayerToggles; onToggle(id: LayerId, v: boolean): void; onClose(): void }) {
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
        {LAYERS.map((l) => (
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
        ))}
      </ul>
    </div>
  );
}

function Line({ children, tone = "ok" }: { children: React.ReactNode; tone?: "ok" | "bad" | "muted" }) {
  const color = tone === "bad" ? "text-red-300" : tone === "muted" ? "text-white/60" : "text-white";
  return <p className={`text-xs leading-relaxed ${color}`}>{children}</p>;
}

/** 켜진 레이어마다 개수·출처·기준 시각 또는 오류를 보여준다 (실패를 감추지 않음) */
export function LayerStatus({ on, quakes, satellites }: { on: LayerToggles; quakes: LayerState<EarthquakesResponse>; satellites: LayerState<SatellitesResponse> }) {
  if (!on.earthquakes && !on.satellites) return null;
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
