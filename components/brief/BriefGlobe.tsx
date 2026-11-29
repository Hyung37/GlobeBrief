"use client";
// 지구본 (components/globe/GlobeCanvas.tsx를 바탕으로): 실사 텍스처 + 국경 + 나라 크기별 줌.
// 추가: 관심 국가 이름표, 선택한 나라 말풍선(시안의 "한국 · 주요 뉴스" 칸 자리에 대표 시세).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { Color, Mesh, MeshPhongMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, type Object3D, type Texture } from "three";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { NUMERIC_TO_ALPHA2, COUNTRY_BY_CODE } from "@/lib/countries";
import { focusAltitude, homeAltitude } from "@/lib/globe/zoom";
import { CAP_RESOLUTION_DEG, GROUND_ALT, pointAltitude } from "@/lib/globe/layer-height";
import { groundPolygons, type GroundTier } from "./globeGroundLayer";
import { sharpDayTexture, webglRendererName } from "@/lib/globe/texture";
import { circleRing, epicenterSize, rippleRadiusDeg, type QuakeWithZone } from "@/lib/layers/earthquakes";
import { displayAltitude, isKoreanSatellite, satelliteLabel, satelliteModel, satPosition, type SatPosition } from "@/lib/layers/satellites";
import { flightSummary, type Flight } from "@/lib/layers/flights";
import type { ConflictPoint, CountryViolence } from "@/lib/layers/conflicts";
import { TIER_STYLE, VIOLENCE_COLOR, VIOLENCE_LABEL } from "./conflictStyle";
import { conflictCardHtml, type RecentEvents } from "./conflictCard";
import { useApp } from "@/components/providers/AppProvider";
import { localeOf, translator } from "@/lib/i18n";
import type { Lang } from "@/lib/contracts/ai";
import { buildSatelliteModel, setSatelliteHighlight } from "./satelliteModels";
import { buildEventMarker, buildQuakeMarker, setMarkerRadius } from "./globeMarkers";
import {
  clearFlightLayer,
  createFlightLayer,
  disposeFlightLayer,
  flightColorFor,
  setFlightColor,
  flightScale,
  pickFlightOnScreen,
  setFlightHighlight,
  setFlightSelection,
  updateFlightMesh,
  type FlightPoint,
} from "./flightsLayer";

type CountryFeature = Feature<Geometry, { name: string }> & { code: string | null };
/** 지진 피해 범위 원 (나라 다각형과 같은 층에 그린다) */
type ZoneFeature = Feature<Geometry, { name: string }> & { code: null; quake: QuakeWithZone };
const isZone = (f: object): f is ZoneFeature => "quake" in f;

/** 위성 레이어에 넘기는 궤도 자료 (위치는 여기서 1초마다 계산) */
export interface GlobeSatellite {
  norad: number;
  name: string;
  label: string;
  line1: string;
  line2: string;
}

/** 분쟁·폭력 레이어에 넘기는 값: 나라별 연간 폭력(단계)과 최근 사건 지점 */
export interface GlobeConflicts {
  /** UCDP 연간 자료 연도 (예: 2025) */
  year: number;
  countries: Map<string, CountryViolence>;
  points: ConflictPoint[];
  /** 나라별 최근 90일 사건 수. 최근 사건 자료를 못 받았으면 null (0건과 구분) */
  recent: Record<string, RecentEvents> | null;
}
/** 전투 지점: 진앙 점과 같은 점 층에 그리므로 표시를 붙여 구분한다 */
type BattlePoint = ConflictPoint & { battle: true };
const isBattle = (d: object): d is BattlePoint => "battle" in d;
/** 진앙 점 아래 흰 테두리(조금 더 넓고 낮은 흰 원): 빨간 분쟁 나라 위에서도 진앙이 보이게 */
/** 진앙 원판의 흰 테두리 두께(도) — 진앙 크기에 더한다 */
const QUAKE_RING_PAD = 0.07;

/** 지구본에서 누른 레이어 항목 */
export type LayerPick =
  | { kind: "quake"; quake: QuakeWithZone }
  | { kind: "conflict"; point: ConflictPoint }
  /** 분쟁 나라 카드 (둘러보기에서 분쟁 나라를 누르면 고정). recent가 null이면 최근 사건 자료 없음 */
  | { kind: "conflictCountry"; code: string; violence: CountryViolence; year: number; recent: RecentEvents | null }
  | { kind: "satellite"; satellite: GlobeSatellite; position: SatPosition }
  | { kind: "flight"; flight: Flight; position: { lat: number; lng: number } };

/** 비행기 레이어: 물체 하나(InstancedMesh)에 모든 비행기를 그린다 */
const FLIGHT_LAYER = [{ id: "flights" }];
const NO_LAYER: object[] = [];

type SatPoint = GlobeSatellite & SatPosition & { alt: number };

const SAT_TICK_MS = 1000;
const NO_QUAKES: QuakeWithZone[] = [];
const NO_SATS: GlobeSatellite[] = [];
const NO_POINTS: SatPoint[] = [];

/**
 * 위성 위치를 1초마다 다시 계산한다. 위성마다 같은 객체를 계속 쓰고 위치만 바꿔서, 지구본이 3D 모형을
 * 매초 새로 만들지 않고 옮기기만 하게 한다. 위성이 없으면 계산도 없다.
 */
function useSatellitePoints(satellites: GlobeSatellite[]): SatPoint[] {
  const [points, setPoints] = useState<SatPoint[]>(NO_POINTS);
  useEffect(() => {
    if (!satellites.length) return;
    const byId = new Map<number, SatPoint>();
    const tick = () => {
      const at = new Date();
      const out: SatPoint[] = [];
      for (const s of satellites) {
        const p = satPosition(s, at);
        if (!p) continue;
        const alt = displayAltitude(p.altKm);
        let o = byId.get(s.norad);
        if (o) Object.assign(o, p, { alt });
        else byId.set(s.norad, (o = { ...s, ...p, alt }));
        out.push(o);
      }
      setPoints(out);
    };
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, SAT_TICK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [satellites]);
  return satellites.length ? points : NO_POINTS;
}

export interface GlobeCommand {
  /** 같은 명령을 다시 보내도 실행되도록 늘 증가하는 번호 */
  seq: number;
  kind: "focus" | "zoomIn" | "zoomOut" | "reset";
  code?: string;
}

export interface GlobeLabel {
  code: string;
  kind: "selected" | "interest";
  title: string;
  subtitle?: string;
  /** 말풍선 오른쪽 안내 문구 (예: 둘러보기 중 "자세히 보기") */
  action?: string;
}

interface Props {
  selected: string | null;
  /** 시장 정보를 지원하는 나라 (국경을 밝게) */
  supported: string[];
  /** 관심 국가 (노란 색조) */
  highlighted: string[];
  labels: GlobeLabel[];
  command: GlobeCommand | null;
  /** 천천히 저절로 돌기 (사용자가 '동작 줄이기'를 켰으면 무시) */
  autoRotate?: boolean;
  /** 화면 밖(스크롤해서 안 보임): 그리기를 멈춰 노트북·휴대폰 부담을 줄인다 */
  paused?: boolean;
  onSelect(code: string): void;
  /** 이름표·말풍선을 눌렀을 때. 없으면 onSelect */
  onLabelClick?(label: GlobeLabel): void;
  onFailure(reason: string): void;
  /** 지진 레이어: 진앙 점 + 피해 범위 원. 없으면 안 그림 */
  quakes?: QuakeWithZone[];
  /** 위성 레이어: 3D 모형이 실시간 위치로 움직임. 없으면 안 그림 */
  satellites?: GlobeSatellite[];
  /** 비행기 레이어(구독자 전용): 받은 위치에서 속도·방향으로 1초마다 예측 이동. `maxSec`초까지만 예측. 없으면 안 그림 */
  flights?: { list: Flight[]; maxSec: number };
  /** 분쟁 지역 레이어(UCDP): 전쟁 국가를 빨간 반투명으로, 최근 전투 지점을 주황 점으로. 없으면 안 그림 */
  conflicts?: GlobeConflicts;
  onLayerPick?(pick: LayerPick): void;
  /** 고른 위성(NORAD 번호)·비행기(ICAO 주소): 카드를 닫을 때까지 지구본에서 고리로 표시 */
  selectedSatellite?: number | null;
  selectedFlight?: string | null;
}

/** OrbitControls 기본값 2.0(한 바퀴 약 30초)보다 훨씬 느리게: 한 바퀴 약 3분 */
const AUTO_ROTATE_SPEED = 0.33;

/** 시작 화면: 동아시아를 가운데 둔 전체 지구본. 고도는 영역 비율에 맞춰 지구가 다 보이게 */
const HOME_CENTER = { lat: 30, lng: 127 };
const MAX_ZOOM_OUT = 4;
const TEX = "/textures";
/**
 * 국경: Natural Earth 1:5천만 (1:1억1천만보다 해안선·국경이 훨씬 촘촘하다). 작은 섬 빼기·날짜변경선 잇기·
 * 굴곡 줄이기를 미리 해 둔 파일(scripts/build-globe-borders.ts) — 브라우저에서 하면 화면이 멈춘다.
 */
const MAP_URL = "/data/countries-globe.json";
/** 구름 최대 불투명도: 너무 진하면 땅이 뿌옇게 가려진다 */
const CLOUD_OPACITY = 0.45;
/**
 * 나라를 골랐을 때 구름 최대 불투명도. 예전엔 고른 나라를 구름(1.006) 위로 띄웠는데, 그만큼 높으면 비스듬히 볼 때
 * 지구 사진과 크게 어긋났다(칠레가 바다 쪽으로 밀려 보임, 2026-11-30). 이제 고른 나라는 땅에 붙여 두고 구름을 옅게 한다.
 */
const SELECTED_CLOUD_OPACITY = 0.12;
/**
 * 지표면 위 높이(지구 반지름 = 1, lib/globe/layer-height.ts). 나라·고른 나라·피해 범위 원은 땅에 붙인다(1km 미만) —
 * 띄우면 비스듬히 볼 때 지구 사진과 어긋났다(시차, 2026-11-30). 땅과의 깜빡임은 깊이 보정(globeGroundLayer.ts)이 막는다.
 * 점(진앙·분쟁 사건)은 나라 면보다 위(마우스가 먼저 닿게), 가까이 갈수록 낮추고, 구름이 보일 때만 구름(1.006) 위로(아래 값).
 * 순서: 나라 < 고른 나라 < 피해 범위 원 < (구름 — 나라를 고르면 옅게) < 점
 * 점은 땅에서 솟은 기둥이 아니라 그 높이에 띄운 납작한 원판이다(globeMarkers.ts — 기둥이면 높이만큼 탑처럼 보였다)
 */
const ALT_ABOVE_CLOUDS = { pointHigh: 0.0074 };
/** 카메라 높이별 구름 불투명도: 가까이 갈수록 걷어 땅이 잘 보이게 (나라를 골랐으면 최대값을 낮춘다) */
const cloudOpacity = (cameraAlt: number, max = CLOUD_OPACITY) => Math.max(0, Math.min(max, (cameraAlt - 0.35) / 1.4));
/** 마우스와 비행기 사이 화면 거리(픽셀)가 이 안이면 그 비행기를 강조·선택한다. 손가락으로 누를 때는 더 넉넉하게 */
const HOVER_PX = 14;
const TAP_PX = 24;

function loadTexture(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => new TextureLoader().load(url, resolve, undefined, reject));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ── 상태와 무관한 지구본 표시 함수: 한 번만 만들어 다시 그릴 때 지구본이 층을 다시 계산하지 않게 ──
const TIP = "padding:4px 8px;border-radius:8px;color:#fff;font:600 12px Pretendard Variable,sans-serif";

/** 빈 값이면 다각형 옆면(보이지 않는 벽)을 아예 만들지 않는다 — 투명하게 그리던 것을 빼서 물체 수를 줄인다 */
const polygonSideColor = () => "";

// 말풍선 글은 표시 언어를 따르므로 언어마다 한 벌씩 만든다 (언어가 바뀔 때만 지구본이 다시 계산)
const polygonLabelFor = (lang: Lang, conflicts: GlobeConflicts | undefined) => {
  const t = translator(lang);
  return (f: object): string => {
    if (isZone(f)) {
      const km = Math.round(f.quake.damage!.radiusKm);
      return `<div style="${TIP};background:rgba(127,29,29,.9)">${t(`피해 예상 범위 · 반경 약 ${km}km (진도 VI 이상)`, `Expected damage area · about ${km} km radius (intensity VI+)`)}</div>`;
    }
    const code = (f as CountryFeature).code;
    const c = code ? COUNTRY_BY_CODE.get(code) : null;
    if (!c) return "";
    const name = lang === "en" ? c.name_en : `${c.name_ko} · ${c.name_en}`;
    const v = code ? conflicts?.countries.get(code) : undefined;
    if (!v) return `<div style="${TIP};background:rgba(2,6,23,.85)">${name}</div>`;
    const recent = conflicts!.recent ? (conflicts!.recent[code!] ?? { count: 0, deaths: 0 }) : null;
    return conflictCardHtml({ name, v, year: conflicts!.year, recent, lang });
  };
};

/** 말풍선과 지구본 영역 가장자리 사이 최소 여백(px) */
const LABEL_EDGE = 8;

// 카메라가 움직일 때마다(회전 중이면 매 프레임) 이름표마다 불린다: 위치를 먼저 다 읽고 나서 쓰고, 바뀐 것만 쓴다
// (쓰고 읽기를 번갈아 하면 이름표마다 브라우저가 배치를 다시 계산한다)
function labelVisibility(el: HTMLElement, visible: boolean) {
  const b = el.querySelector("button");
  // 나라가 화면 가장자리에 있으면 말풍선을 안쪽으로 밀어 잘리지 않게 한다 (점은 제자리, 좁은 휴대폰 화면에서 특히)
  let transform: string | null = null;
  if (b && visible) {
    const area = el.closest<HTMLElement>("[data-globe-surface]")?.getBoundingClientRect();
    if (area) {
      const x = el.getBoundingClientRect().left; // 점(기준 위치)
      const half = b.offsetWidth / 2;
      const min = area.left + LABEL_EDGE + half;
      const max = area.right - LABEL_EDGE - half;
      const dx = max < min ? 0 : Math.min(Math.max(x, min), max) - x;
      transform = `translate(calc(-50% + ${Math.round(dx)}px), -100%)`;
    }
  }
  const opacity = visible ? "1" : "0";
  if (el.style.opacity !== opacity) el.style.opacity = opacity;
  if (el.style.pointerEvents !== "none") el.style.pointerEvents = "none";
  if (!b) return;
  const pe = visible ? "auto" : "none";
  if (b.style.pointerEvents !== pe) b.style.pointerEvents = pe;
  if (transform && b.style.transform !== transform) b.style.transform = transform;
}

/** 물결 한 번이 끝까지 퍼지는 시간(초)과 다시 퍼지는 간격 */
const RIPPLE_SEC = 1.8;
const RIPPLE_REPEAT_MS = 900; // 퍼지는 시간보다 짧게 — 동심원이 두 겹씩 보인다
/** 물결 색: 분쟁 나라의 빨간 칠 위에서도 보이게 밝게(피해 예상 지진은 흰색), 퍼질수록 옅어진다 */
const rippleColor = (d: object) => {
  const rgb = (d as QuakeWithZone).damage ? "255, 255, 255" : "254, 205, 211";
  return (t: number) => `rgba(${rgb}, ${Math.pow(1 - t, 0.6).toFixed(3)})`; // 처음엔 또렷하게, 끝에서 천천히 옅어짐
};

/** 사건 지점 크기: 사망자 수의 로그 (1명 ≈ 0.14, 1,000명 ≈ 0.38) */
const battleSize = (deaths: number) => 0.12 + 0.085 * Math.log10(1 + deaths);
/** 물체 층의 위성인지 (진앙·분쟁 원판과 같은 층에 섞여 있다) */
const isSat = (d: object): d is SatPoint => "norad" in d;
/** 원판 바깥 반지름(도, 확대 배율 곱하기 전): 진앙은 규모 + 흰 테두리, 분쟁 사건은 사망자 */
const markerRadiusDeg = (d: object) => (isBattle(d) ? battleSize(d.deaths) : epicenterSize((d as QuakeWithZone).mag) + QUAKE_RING_PAD);

const pointLabelFor = (lang: Lang) => {
  const t = translator(lang);
  return (d: object): string => {
    if (isBattle(d)) {
      const n = d.events.toLocaleString(localeOf(lang));
      const deaths = d.deaths.toLocaleString(localeOf(lang));
      const names = d.conflictNames.slice(0, 3).join(" / ") + (d.conflictNames.length > 3 ? " …" : "");
      return `<div style="${TIP};background:rgba(15,23,42,.94);max-width:360px;white-space:normal"><span style="color:${VIOLENCE_COLOR[d.violence]}">●</span> ${t(...VIOLENCE_LABEL[d.violence])} · ${t(`사건 ${n}건 · 사망 약 ${deaths}명`, `${n} events · about ${deaths} deaths`)} · ${t(`마지막 ${d.lastDate}`, `last ${d.lastDate}`)}<br><span style="font-weight:500">${esc(names)}</span></div>`;
    }
    const q = d as QuakeWithZone;
    return `<div style="${TIP};background:rgba(127,29,29,.9)">${t(`진앙 · 규모 ${q.mag.toFixed(1)}`, `Epicenter · M${q.mag.toFixed(1)}`)} · ${esc(q.place)}</div>`;
  };
};


const satelliteLabelHtmlFor = (lang: Lang) => {
  const t = translator(lang);
  return (d: object): string => {
    const s = d as SatPoint;
    // 서버가 보낸 이름표(label)는 한국어 — 영어 화면은 원래 이름에서 다시 만든다
    const name = lang === "en" ? satelliteLabel(s.name, lang) : s.label;
    const km = Math.round(s.altKm).toLocaleString(localeOf(lang));
    return `<div style="${TIP};background:rgba(2,6,23,.88)">${esc(name)} · ${t(`고도 ${km}km`, `altitude ${km} km`)}</div>`;
  };
};

export default function BriefGlobe({
  selected,
  supported,
  highlighted,
  labels,
  command,
  autoRotate = false,
  paused = false,
  onSelect,
  onLabelClick,
  onFailure,
  quakes = NO_QUAKES,
  satellites = NO_SATS,
  flights,
  conflicts,
  onLayerPick,
  selectedSatellite = null,
  selectedFlight = null,
}: Props) {
  const { t, lang } = useApp();
  /** 지구본 콜백 안에서 쓰는 번역 (언어가 바뀌어도 지도·텍스처를 다시 받지 않게 ref로) */
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  const polygonLabel = useMemo(() => polygonLabelFor(lang, conflicts), [lang, conflicts]);
  const pointLabel = useMemo(() => pointLabelFor(lang), [lang]);
  const satelliteLabelHtml = useMemo(() => satelliteLabelHtmlFor(lang), [lang]);
  const satPoints = useSatellitePoints(satellites);
  // 피해 범위가 있는 지진만 원으로 (USGS ShakeMap 진도 VI 이상)
  const zones = useMemo<ZoneFeature[]>(
    () =>
      quakes
        .filter((q) => q.damage)
        .map((q) => ({
          type: "Feature",
          properties: { name: q.place },
          geometry: { type: "Polygon", coordinates: [circleRing(q.lat, q.lng, q.damage!.radiusKm)] },
          code: null,
          quake: q,
        })),
    [quakes],
  );
  const ref = useRef<GlobeMethods | undefined>(undefined);
  // 정리할 때 쓸 지구본·이벤트 (2026-11-29): React는 화면에서 내릴 때 ref를 정리 함수보다 먼저 비워서,
  // 정리 함수에서 ref.current를 읽으면 늘 비어 있어 WebGL 컨텍스트를 놓아주지 못했다(여닫을수록 쌓임). 준비될 때 따로 잡아 둔다.
  const mounted = useRef<{ globe: GlobeMethods; onLost: (ev: Event) => void } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const clouds = useRef<Mesh | null>(null);
  /** 고른 나라 (그리는 고리에서 깊이 보정 층을 정할 때) */
  const selectedRef = useRef(selected);
  /** 지금 카메라 높이와 구름 최대 불투명도 (나라를 골랐으면 옅게) — 구름을 새로 만들거나 고른 나라가 바뀔 때 쓴다 */
  const camAlt = useRef(2.2);
  const cloudMax = useRef(selected ? SELECTED_CLOUD_OPACITY : CLOUD_OPACITY);
  useEffect(() => {
    selectedRef.current = selected;
    cloudMax.current = selected ? SELECTED_CLOUD_OPACITY : CLOUD_OPACITY;
    (clouds.current?.material as MeshPhongMaterial | undefined)?.setValues({ opacity: cloudOpacity(camAlt.current, cloudMax.current) });
  }, [selected]);
  const pending = useRef<GlobeCommand | null>(null);
  const ready = useRef(false);
  /** 지구본이 화면에 있는 동안 true (늦게 도착한 사진을 버리는 데 쓴다) */
  const alive = useRef(true);
  const onLabelRef = useRef<(l: GlobeLabel) => void>((l) => onSelect(l.code));
  const autoRotateRef = useRef(autoRotate);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [features, setFeatures] = useState<CountryFeature[]>([]);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    onLabelRef.current = onLabelClick ?? ((l) => onSelect(l.code));
  }, [onSelect, onLabelClick]);

  const applyAutoRotate = useCallback((g: GlobeMethods) => {
    const c = g.controls();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    c.autoRotate = autoRotateRef.current && !reduce;
    c.autoRotateSpeed = AUTO_ROTATE_SPEED;
  }, []);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    const g = ref.current;
    if (g && ready.current) applyAutoRotate(g);
  }, [autoRotate, applyAutoRotate]);

  useEffect(() => {
    const ctl = new AbortController();
    fetch(MAP_URL, { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`map ${r.status}`);
        return r.json();
      })
      .then((fc: FeatureCollection<Geometry, { name: string }>) => {
        setFeatures(fc.features.map((f) => ({ ...f, code: f.id != null ? (NUMERIC_TO_ALPHA2.get(String(f.id).padStart(3, "0")) ?? null) : null })));
      })
      .catch((e) => {
        if (e.name !== "AbortError") onFailure(tRef.current("지도 데이터를 불러오지 못했습니다.", "Couldn't load the map data."));
      });
    return () => ctl.abort();
  }, [onFailure]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const home = useCallback(() => {
    const el = box.current;
    const aspect = el && el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 1;
    return { ...HOME_CENTER, altitude: homeAltitude(aspect) };
  }, []);

  const runCommand = useCallback((g: GlobeMethods, cmd: GlobeCommand) => {
    const pov = g.pointOfView();
    if (cmd.kind === "focus" && cmd.code) {
      const c = COUNTRY_BY_CODE.get(cmd.code);
      if (c) {
        // 나라 크기만큼 줌: 작은 나라는 가까이, 큰 나라는 멀리 (lib/globe/zoom.ts). 좁은 화면은 조금 더 멀리.
        const narrow = (box.current?.clientWidth ?? window.innerWidth) < 640;
        g.pointOfView({ lat: c.centroid[0], lng: c.centroid[1], altitude: focusAltitude(c.radius_deg, { narrow }) }, 1200);
      }
    } else if (cmd.kind === "zoomIn") g.pointOfView({ altitude: Math.max(pov.altitude * 0.7, 0.15) }, 350);
    else if (cmd.kind === "zoomOut") g.pointOfView({ altitude: Math.min(pov.altitude * 1.4, Math.max(MAX_ZOOM_OUT, home().altitude)) }, 350);
    else if (cmd.kind === "reset") g.pointOfView(home(), 900);
  }, [home]);

  const material = useMemo(
    () => new MeshPhongMaterial({ color: new Color("#1b3a63"), specular: new Color("#4a5a6a"), shininess: 18, bumpScale: 4 }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  const onReady = useCallback(() => {
    const g = ref.current;
    if (!g) return;
    const renderer = g.renderer();
    const small = window.innerWidth < 1024;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const onLost = (ev: Event) => {
      ev.preventDefault();
      onFailure(tRef.current("WebGL 컨텍스트가 손실되었습니다.", "The WebGL context was lost."));
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    mounted.current = { globe: g, onLost };
    renderer.domElement.setAttribute("aria-hidden", "true");
    g.pointOfView(home(), 0);
    ready.current = true;
    if (pending.current) runCommand(g, pending.current);
    const c = g.controls();
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = g.getGlobeRadius() * 1.12;
    applyAutoRotate(g);

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    const prep = (t: Texture, srgb = false) => {
      t.anisotropy = anisotropy;
      if (srgb) t.colorSpace = SRGBColorSpace;
      return t;
    };
    // 지구 사진(NASA Blue Marble): 작은 2k를 먼저 입혀 빨리 보이고, 선명한 사진(큰 화면 8k, 휴대폰·8k를
    // 못 쓰는 GPU는 4k, CPU로 그리는 환경은 없음 — lib/globe/texture.ts)을 받으면 바꿔 끼운다.
    // 화면이 닫힌 뒤 도착한 사진은 바로 버린다.
    const sharp = sharpDayTexture({
      small,
      maxTextureSize: renderer.capabilities.maxTextureSize,
      rendererName: webglRendererName(renderer.getContext()),
    });
    Promise.all([
      loadTexture(`${TEX}/earth-day-2k.webp`),
      loadTexture(`${TEX}/earth-bump-2k.jpg`),
      loadTexture(`${TEX}/earth-water-2k.jpg`),
    ])
      .then(([day, bump, water]) => {
        if (!alive.current) return [day, bump, water].forEach((t) => t.dispose());
        material.map = prep(day, true);
        material.bumpMap = prep(bump);
        material.specularMap = prep(water);
        material.color.set("#ffffff");
        material.needsUpdate = true;
        if (!sharp) return;
        return loadTexture(`${TEX}/earth-day-${sharp}.webp`).then((hi) => {
          if (!alive.current) return hi.dispose();
          const prev = material.map;
          material.map = prep(hi, true);
          material.needsUpdate = true;
          prev?.dispose();
        });
      })
      .catch(() => {});
    // 구름도 큰 화면(GPU)만 4k
    loadTexture(`${TEX}/clouds-alpha-${sharp === "8k" ? "4k" : "2k"}.jpg`)
      .then((alpha) => {
        if (!alive.current) return alpha.dispose();
        const mesh = new Mesh(
          new SphereGeometry(g.getGlobeRadius() * 1.006, 96, 96),
          new MeshPhongMaterial({ color: "#ffffff", alphaMap: prep(alpha), transparent: true, opacity: cloudOpacity(camAlt.current, cloudMax.current), depthWrite: false }),
        );
        g.scene().add(mesh);
        clouds.current = mesh;
      })
      .catch(() => {});
  }, [material, onFailure, runCommand, applyAutoRotate, home]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let frame = 0;
    const tierOf = (f: unknown): GroundTier => (isZone(f as object) ? "zone" : (f as CountryFeature | undefined)?.code === selectedRef.current ? "selected" : "country");
    const tick = () => {
      if (clouds.current && !reduce) clouds.current.rotation.y += 0.00012;
      // 나라 면·국경선을 땅에 붙여 그리는 깊이 보정 — 새로 생긴 나라 객체·고른 나라 변화를 잠깐마다(약 0.25초) 반영
      const g = ref.current;
      if (g && ++frame % 15 === 0) groundPolygons(g.scene(), tierOf);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    alive.current = true;
    return () => {
      alive.current = false;
      cancelAnimationFrame(raf);
      const m = clouds.current;
      if (m) {
        m.geometry.dispose();
        (m.material as MeshPhongMaterial).alphaMap?.dispose();
        (m.material as MeshPhongMaterial).dispose();
      }
      material.map?.dispose();
      material.bumpMap?.dispose();
      material.specularMap?.dispose();
      // 준비될 때 잡아 둔 지구본으로 정리한다 (이 시점의 ref.current는 React가 이미 비웠다)
      const m2 = mounted.current;
      mounted.current = null;
      if (m2) {
        m2.globe.pauseAnimation();
        const renderer = m2.globe.renderer();
        renderer.domElement.removeEventListener("webglcontextlost", m2.onLost); // 일부러 놓는 것은 오류로 알리지 않게 먼저 뗀다
        renderer.dispose();
        renderer.forceContextLoss(); // 둘러보기·화면 이동으로 여닫을 때 WebGL 컨텍스트가 쌓이지 않게
      }
    };
  }, [material]);

  // 가까이 갈수록 구름을 걷어 선택한 나라가 잘 보이게
  // 카메라 높이(0.1 단위로 반올림). 진앙 점을 확대할수록 작게 그려 피해 범위 원이 점에 가리지 않게 한다
  const [povAlt, setPovAlt] = useState(2.2);
  const onZoom = useCallback((pov: { altitude: number }) => {
    camAlt.current = pov.altitude;
    const m = clouds.current?.material as MeshPhongMaterial | undefined;
    m?.setValues({ opacity: cloudOpacity(pov.altitude, cloudMax.current) });
    const a = Math.round(pov.altitude * 10) / 10;
    setPovAlt((prev) => (prev === a ? prev : a));
  }, []);
  const epicenterScale = Math.min(1, Math.max(0.1, povAlt / 2.2));

  useEffect(() => {
    if (!command) return;
    pending.current = command;
    const g = ref.current;
    if (g && ready.current) runCommand(g, command);
  }, [command, runCommand]);

  const sup = useMemo(() => new Set(supported), [supported]);
  const hot = useMemo(() => new Set(highlighted), [highlighted]);

  // 나라 다각형 + 지진 피해 범위 원을 한 층에 (원이 나라 위에 살짝 떠 있게)
  const polygons = useMemo<object[]>(() => (zones.length ? [...features, ...zones] : features), [features, zones]);
  // 진앙 + 분쟁 사건 지점: 납작한 원판으로 물체 층에 (위성과 같은 층)
  const markers = useMemo<object[]>(() => {
    const battles = conflicts?.points.length ? conflicts.points.map((p): BattlePoint => ({ ...p, battle: true })) : [];
    return [...quakes, ...battles];
  }, [quakes, conflicts]);
  const violence = conflicts?.countries;

  // 지구본은 값(함수)이 바뀐 속성만 다시 계산한다. 위성 위치가 1초마다 바뀌어 다시 그려질 때
  // 나라 다각형·진앙 점을 매번 다시 계산하지 않도록, 아래 함수들은 쓰는 값이 바뀔 때만 새로 만든다.
  const cap = useCallback(
    (f: object) => {
      if (isZone(f)) return "rgba(239, 68, 68, 0.28)";
      const code = (f as CountryFeature).code;
      if (code && code === selected) return "rgba(56, 189, 248, 0.40)";
      const v = code ? violence?.get(code) : undefined;
      if (code && code === hover) return v ? TIER_STYLE[v.tier as 1].hover : "rgba(255, 255, 255, 0.20)";
      if (v) return TIER_STYLE[v.tier as 1].fill;
      if (code && hot.has(code)) return "rgba(251, 191, 36, 0.30)";
      return "rgba(255, 255, 255, 0.01)";
    },
    [selected, hover, hot, violence],
  );
  const stroke = useCallback(
    (f: object) => {
      if (isZone(f)) return "rgba(248, 113, 113, 0.95)";
      const code = (f as CountryFeature).code;
      if (code && code === selected) return "rgba(125, 211, 252, 1)";
      const v = code ? violence?.get(code) : undefined;
      if (v) return TIER_STYLE[v.tier as 1].stroke;
      if (code && hot.has(code)) return "rgba(252, 211, 77, 0.9)";
      if (code && sup.has(code)) return "rgba(186, 230, 253, 0.75)";
      return "rgba(255, 255, 255, 0.25)";
    },
    [selected, hot, sup, violence],
  );
  const far = cloudOpacity(povAlt) > 0.05; // 구름이 보일 만큼 멀리서 볼 때
  // 점(진앙·분쟁 사건)은 나라 면보다 늘 위, 가까이 갈수록 낮춘다 (카메라 높이 0.1 단위로만 바뀜 — 그때만 다시 계산)
  const pointAlt = useMemo(() => (far ? ALT_ABOVE_CLOUDS.pointHigh : pointAltitude(povAlt)), [far, povAlt]);

  // ── 지진 물결: 진앙에서 동심원이 주기적으로 퍼진다 (분쟁 사건은 멈춘 점 — 겹쳐도 구분되게, 2026-11-28) ──
  // 물결은 지구본 라이브러리가 마우스 대상에서 빼므로(rings) 나라·점 고르기를 막지 않는다.
  // 동작 줄이기 설정이면 물결 없이 점만. 가까이 갈수록 물결도 작게(화면을 덮지 않게)
  const [reduceMotion] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ripples = reduceMotion ? NO_QUAKES : quakes;
  const rippleRadius = useCallback((d: object) => rippleRadiusDeg((d as QuakeWithZone).mag) * 1.4 * Math.max(0.6, epicenterScale), [epicenterScale]);
  const rippleSpeed = useCallback((d: object) => rippleRadius(d) / RIPPLE_SEC, [rippleRadius]);
  const rippleAltitude = useCallback(() => pointAlt, [pointAlt]);
  const polygonAltitude = useCallback(
    (f: object) => (isZone(f) ? GROUND_ALT.zone : (f as CountryFeature).code === selected ? GROUND_ALT.selected : GROUND_ALT.country),
    [selected],
  );
  const onPolygonHover = useCallback((f: object | null) => setHover(f && !isZone(f) ? (f as CountryFeature).code : null), []);
  // ── 비행기 고르기: 누른 곳(화면 픽셀) 가까이에 비행기가 있으면 그 아래 나라보다 비행기를 먼저 고른다 ──
  const flightPoints = useRef<FlightPoint[]>([]);
  const pickFlightAt = useCallback(
    (ev: MouseEvent | undefined, maxPx = HOVER_PX) => {
      const g = ref.current;
      const el = box.current;
      if (!ev || !g || !el || !flightPoints.current.length) return false;
      const r = el.getBoundingClientRect();
      const hit = pickFlightOnScreen(flightPoints.current, g.camera(), r.width, r.height, ev.clientX - r.left, ev.clientY - r.top, maxPx);
      if (hit) onLayerPick?.({ kind: "flight", flight: hit.flight, position: { lat: hit.lat, lng: hit.lng } });
      return !!hit;
    },
    [onLayerPick],
  );
  const onPolygonClick = useCallback(
    (f: object, ev?: MouseEvent) => {
      if (pickFlightAt(ev)) return;
      if (isZone(f)) return onLayerPick?.({ kind: "quake", quake: f.quake });
      const code = (f as CountryFeature).code;
      if (code) onSelect(code);
    },
    [onLayerPick, onSelect, pickFlightAt],
  );
  const onGlobeClick = useCallback((_at: object, ev?: MouseEvent) => void pickFlightAt(ev), [pickFlightAt]);
  const onMarkerClick = useCallback(
    (d: object) => {
      if (isBattle(d)) {
        const { violence: kind, lat, lng, events, deaths, lastDate, conflictNames } = d;
        return onLayerPick?.({ kind: "conflict", point: { violence: kind, lat, lng, events, deaths, lastDate, conflictNames } });
      }
      onLayerPick?.({ kind: "quake", quake: d as QuakeWithZone });
    },
    [onLayerPick],
  );
  const onObjectClick = useCallback(
    (d: object) => {
      if (!isSat(d)) return onMarkerClick(d);
      const s = d as SatPoint;
      onLayerPick?.({
        kind: "satellite",
        satellite: { norad: s.norad, name: s.name, label: s.label, line1: s.line1, line2: s.line2 },
        position: { lat: s.lat, lng: s.lng, altKm: s.altKm, speedKmS: s.speedKmS },
      });
    },
    [onLayerPick, onMarkerClick],
  );

  // ── 비행기: 하나의 InstancedMesh를 계속 쓰고, 1초마다 예측 위치·방향만 바꾼다 (React 다시 그리기 없음) ──
  const flightLayer = useMemo(() => createFlightLayer(100), []);
  useEffect(() => () => disposeFlightLayer(flightLayer), [flightLayer]);
  const conflictsOn = !!conflicts;
  useEffect(() => setFlightColor(flightLayer, flightColorFor(conflictsOn)), [flightLayer, conflictsOn]);
  const flightList = flights?.list;
  const flightMaxSec = flights?.maxSec ?? 0;
  const planeScale = flightScale(povAlt);

  // 마우스를 올린 비행기: 강조(흰 기체 + 하늘색 고리) + 커서 옆 말풍선 + 손가락 커서. DOM을 직접 바꿔 다시 그리기 없음
  const hoveredFlight = useRef<FlightPoint | null>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const selectedFlightRef = useRef(selectedFlight);
  useEffect(() => {
    selectedFlightRef.current = selectedFlight;
  }, [selectedFlight]);
  const selectedPoint = useCallback(
    () => (selectedFlightRef.current ? (flightPoints.current.find((f) => f.flight.id === selectedFlightRef.current) ?? null) : null),
    [],
  );
  const showHover = useCallback(
    (p: FlightPoint | null, mx?: number, my?: number) => {
      hoveredFlight.current = p;
      // 마우스가 닿은 비행기 (고른 비행기 강조는 따로 — setFlightSelection)
      setFlightHighlight(flightLayer, p, planeScale);
      const el = box.current;
      const tip = tooltip.current;
      if (el) {
        el.style.cursor = p ? "pointer" : "";
        // 비행기 말풍선과 겹치지 않게 그 아래 나라 이름 말풍선(지구본 라이브러리 툴팁)을 숨긴다.
        // 라이브러리가 display를 직접 바꾸므로 건드리지 않는 visibility로 숨긴다
        const countryTip = el.querySelector<HTMLElement>(".float-tooltip-kap");
        if (countryTip) countryTip.style.visibility = p ? "hidden" : "";
      }
      if (!tip) return;
      if (!p) {
        tip.style.display = "none";
        return;
      }
      tip.textContent = flightSummary(p.flight, lang);
      if (mx != null && my != null) tip.style.transform = `translate(${Math.round(mx + 14)}px, ${Math.round(my + 16)}px)`;
      tip.style.display = "block";
    },
    [flightLayer, planeScale, lang],
  );
  // 비행기를 고르거나 카드를 닫으면 강조를 바로 바꾼다
  useEffect(() => {
    setFlightSelection(flightLayer, selectedPoint(), planeScale);
  }, [selectedFlight, flightLayer, planeScale, selectedPoint]);

  useEffect(() => {
    if (!flightList?.length) {
      flightPoints.current = clearFlightLayer(flightLayer);
      showHover(null);
      return;
    }
    const radius = ref.current?.getGlobeRadius() ?? 100;
    const tick = () => {
      flightPoints.current = updateFlightMesh(flightLayer.mesh, flightList, Date.now() / 1000, flightMaxSec, planeScale, radius);
      // 강조한 비행기도 같이 옮긴다 (말풍선은 그대로)
      const h = hoveredFlight.current;
      if (h) showHover(flightPoints.current.find((p) => p.flight.id === h.flight.id) ?? null);
      setFlightSelection(flightLayer, selectedPoint(), planeScale); // 고른 비행기 강조도 같이 옮긴다
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [flightLayer, flightList, flightMaxSec, planeScale, showHover, selectedPoint]);

  // 마우스 이동: 한 화면(프레임)에 한 번만 찾는다. 드래그 중(버튼 누름)에는 찾지 않는다
  useEffect(() => {
    const el = box.current;
    if (!el || !flightList?.length) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    const run = () => {
      raf = 0;
      const e = last;
      const g = ref.current;
      if (!e || !g) return;
      // 드래그 중·터치·이름표(말풍선) 위에서는 강조하지 않는다 — 이름표가 클릭을 가져가므로 강조와 클릭이 어긋나지 않게
      if (e.buttons || e.pointerType === "touch" || !(e.target instanceof HTMLCanvasElement)) return showHover(null);
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      showHover(pickFlightOnScreen(flightPoints.current, g.camera(), r.width, r.height, mx, my, HOVER_PX), mx, my);
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(run);
    };
    const leave = () => {
      last = null;
      showHover(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      showHover(null);
    };
  }, [flightList, showHover]);

  // 키 큰 말풍선(분쟁 나라 카드)이 아래로 잘리지 않게: 라이브러리(float-tooltip)는 바닥 100px 안에서만 위로 뒤집으므로,
  // 라이브러리가 위치를 정한 뒤(같은 mousemove가 바깥 상자로 올라올 때) 넘치면 위로 올린다
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = (e: MouseEvent) => {
      const tip = el.querySelector<HTMLElement>(".float-tooltip-kap");
      if (!tip || tip.style.display === "none") return;
      const area = el.getBoundingClientRect();
      const y = e.clientY - area.top;
      const h = tip.offsetHeight;
      if (y + 21 + h <= area.height - LABEL_EDGE) return; // 라이브러리 기본: 커서 21px 아래
      const dy = y - 6 - h >= LABEL_EDGE ? "calc(-100% - 6px)" : `${Math.round(area.height - LABEL_EDGE - h - y)}px`;
      tip.style.transform = tip.style.transform.replace(/,[^,]+\)$/, `,${dy})`);
    };
    el.addEventListener("mousemove", fit);
    return () => el.removeEventListener("mousemove", fit);
  }, []);

  // 화면 밖이면 그리기(애니메이션 반복)를 멈추고, 다시 보이면 이어 그린다
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    if (paused) g.pauseAnimation();
    else g.resumeAnimation();
  }, [paused]);

  // ── 위성 강조: 모형을 번호별로 기억해 두고 마우스가 닿은(옅은 고리)·고른(진한 고리) 위성만 고리를 켠다 ──
  const satObjects = useRef(new Map<number, Object3D>());
  // 진앙·분쟁 원판 (자료 객체 → 원판). 크기는 확대 정도에 따라 아래에서 다시 맞춘다
  const markerObjects = useRef(new Map<object, Object3D>());
  const markerScale = useRef(epicenterScale);
  const objectThree = useCallback((d: object) => {
    if (isSat(d)) {
      const s = d as SatPoint;
      const o = buildSatelliteModel(satelliteModel(s.name), isKoreanSatellite(s.name));
      satObjects.current.set(s.norad, o);
      return o;
    }
    const o = isBattle(d) ? buildEventMarker(VIOLENCE_COLOR[d.violence]) : buildQuakeMarker(!!(d as QuakeWithZone).damage);
    setMarkerRadius(o, markerRadiusDeg(d) * markerScale.current);
    markerObjects.current.set(d, o);
    return o;
  }, []);
  // 확대할수록 원판을 작게 (진앙이 피해 범위 원을 가리지 않게), 사라진 표시는 잊는다
  useEffect(() => {
    markerScale.current = epicenterScale;
    const live = new Set(markers);
    for (const [d, o] of markerObjects.current) {
      if (!live.has(d)) markerObjects.current.delete(d);
      else setMarkerRadius(o, markerRadiusDeg(d) * epicenterScale);
    }
  }, [epicenterScale, markers]);
  const objects = useMemo<object[]>(() => (markers.length ? [...satPoints, ...markers] : satPoints), [satPoints, markers]);
  const objectAltitude = useCallback((d: object) => (isSat(d) ? (d as SatPoint).alt : pointAlt), [pointAlt]);
  const objectLabel = useCallback((d: object) => (isSat(d) ? satelliteLabelHtml(d) : pointLabel(d)), [satelliteLabelHtml, pointLabel]);
  const [hoverSat, setHoverSat] = useState<number | null>(null);
  const onObjectHover = useCallback((d: object | null) => setHoverSat(d && isSat(d) ? (d as SatPoint).norad : null), []);
  useEffect(() => {
    if (!satPoints.length) satObjects.current.clear();
    for (const [norad, o] of satObjects.current)
      setSatelliteHighlight(o, norad === selectedSatellite ? "selected" : norad === hoverSat ? "hover" : "none");
  }, [satPoints, hoverSat, selectedSatellite]);

  const flightObject = useCallback(() => flightLayer.group, [flightLayer]);
  const onCustomLayerClick = useCallback((_obj: object, ev: MouseEvent) => void pickFlightAt(ev, TAP_PX), [pickFlightAt]);

  // 이름표: 점은 나라 중심에, 글상자는 점 바로 위 가운데에 붙인다
  const labelData = useMemo(
    () =>
      labels
        .map((l) => ({ ...l, c: COUNTRY_BY_CODE.get(l.code) }))
        .filter((l) => l.c)
        .map((l) => ({ ...l, lat: l.c!.centroid[0], lng: l.c!.centroid[1] })),
    [labels],
  );
  const makeLabel = useCallback((d: object) => {
    const l = d as GlobeLabel;
    const el = document.createElement("div");
    el.style.position = "relative";
    el.style.transition = "opacity .25s";
    const sel = l.kind === "selected";
    el.innerHTML = `
      <span style="position:absolute;left:0;top:0;width:${sel ? 12 : 8}px;height:${sel ? 12 : 8}px;transform:translate(-50%,-50%);border-radius:9999px;background:${sel ? "#38bdf8" : "#fbbf24"};box-shadow:0 0 0 3px rgba(255,255,255,.85),0 0 14px ${sel ? "#38bdf8" : "#fbbf24"}"></span>
      <button type="button" data-code="${esc(l.code)}" style="position:absolute;left:0;top:${sel ? -14 : -10}px;transform:translate(-50%,-100%);width:max-content;pointer-events:auto;white-space:nowrap;display:flex;align-items:center;gap:8px;cursor:pointer;
        padding:${sel ? "8px 12px 8px 8px" : "3px 9px"};border-radius:${sel ? 14 : 9999}px;
        background:rgba(8,15,35,.78);border:1px solid rgba(255,255,255,${sel ? 0.5 : 0.25});backdrop-filter:blur(6px);color:#fff;
        font:600 ${sel ? 14 : 12}px 'Pretendard Variable',Pretendard,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35)">
        ${sel ? `<img src="/flags/${esc(l.code)}.svg" alt="" style="width:28px;height:19px;border-radius:3px;object-fit:cover">` : ""}
        <span style="display:flex;flex-direction:column;align-items:flex-start;line-height:1.25">
          <span>${esc(l.title)}</span>
          ${l.subtitle ? `<span style="font-weight:500;font-size:11px;color:rgba(255,255,255,.75)">${esc(l.subtitle)}</span>` : ""}
        </span>
        ${
          l.action
            ? `<span style="margin-left:4px;padding:4px 8px;border-radius:9999px;background:rgba(56,189,248,.22);color:#e0f2fe;font-size:12px">${esc(l.action)} ›</span>`
            : sel
              ? `<span aria-hidden style="margin-left:4px;color:rgba(255,255,255,.7)">›</span>`
              : ""
        }
      </button>`;
    const button = el.querySelector("button")!;
    // 지구본 라이브러리는 영역 전체의 pointerdown/pointerup으로 "마우스 아래 나라 클릭"을 만든다. 말풍선을 누를 때 그게 같이
    // 일어나면, 말풍선 아래가 그 나라 땅일 때 "같은 나라 다시 누름 = 선택 해제"가 되어 둘러보기를 나가며 국가 카드가 사라졌다.
    // 그래서 말풍선에서 시작한 누르기는 지구본에 전하지 않는다 (2026-11-27)
    button.addEventListener("pointerdown", (e) => e.stopPropagation());
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      onLabelRef.current(l);
    });
    return el;
  }, []);

  return (
    // data-globe-surface: 여기를 마우스 왼쪽 버튼으로 누르면 자동 회전이 멈춘다 (useAutoRotate)
    <div ref={box} data-globe-surface="" className="absolute inset-0">
      {size.w > 0 && (
        <Globe
          ref={ref}
          width={size.w}
          height={size.h}
          backgroundColor="rgba(0,0,0,0)"
          backgroundImageUrl={`${TEX}/night-sky.jpg`}
          globeMaterial={material}
          globeCurvatureResolution={2}
          showAtmosphere
          atmosphereColor="#6cb6ff"
          atmosphereAltitude={0.2}
          polygonsData={polygons}
          polygonCapColor={cap}
          polygonSideColor={polygonSideColor}
          polygonStrokeColor={stroke}
          polygonAltitude={polygonAltitude}
          polygonCapCurvatureResolution={CAP_RESOLUTION_DEG}
          polygonsTransitionDuration={300}
          polygonLabel={polygonLabel}
          onPolygonHover={onPolygonHover}
          onPolygonClick={onPolygonClick}
          htmlElementsData={labelData}
          htmlLat="lat"
          htmlLng="lng"
          htmlAltitude={0.015}
          htmlElement={makeLabel}
          htmlTransitionDuration={0}
          htmlElementVisibilityModifier={labelVisibility}
          // ── 지진: 진앙 점(크기 = 규모, 확대할수록 작아짐). 피해 범위 원은 위 다각형 층에 ──
          ringsData={ripples}
          ringLat="lat"
          ringLng="lng"
          ringAltitude={rippleAltitude}
          ringColor={rippleColor}
          ringMaxRadius={rippleRadius}
          ringPropagationSpeed={rippleSpeed}
          ringRepeatPeriod={RIPPLE_REPEAT_MS}
          // ── 물체 층: 위성(실제 모양을 본뜬 3D 모형, 1초마다 위치 계산) + 진앙·분쟁 사건(납작한 원판, 지표를 향해 눕힘) ──
          objectsData={objects}
          objectLat="lat"
          objectLng="lng"
          objectAltitude={objectAltitude}
          objectThreeObject={objectThree}
          objectLabel={objectLabel}
          onObjectClick={onObjectClick}
          onObjectHover={onObjectHover}
          // ── 비행기(구독자 전용): 진행 방향을 향한 모형, 1초마다 예측 이동 ──
          customLayerData={flightList?.length ? FLIGHT_LAYER : NO_LAYER}
          customThreeObject={flightObject}
          onCustomLayerClick={onCustomLayerClick}
          onGlobeClick={onGlobeClick}
          onZoom={onZoom}
          onGlobeReady={onReady}
        />
      )}
      {/* 마우스를 올린 비행기 말풍선 (위치·글자는 showHover가 직접 바꾼다) */}
      <div
        ref={tooltip}
        aria-hidden
        style={{ display: "none" }}
        className="pointer-events-none absolute left-0 top-0 z-10 whitespace-nowrap rounded-lg bg-[rgba(2,6,23,.9)] px-2.5 py-1 text-xs font-semibold text-white shadow-lg ring-1 ring-sky-400/70"
      />
    </div>
  );
}
