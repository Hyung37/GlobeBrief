"use client";
// 지구본 (components/globe/GlobeCanvas.tsx를 바탕으로): 실사 텍스처 + 국경 + 나라 크기별 줌.
// 추가: 관심 국가 이름표, 선택한 나라 말풍선(시안의 "한국 · 주요 뉴스" 칸 자리에 대표 시세).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { Color, Mesh, MeshPhongMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, type Texture } from "three";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, Geometry } from "geojson";
import { NUMERIC_TO_ALPHA2, COUNTRY_BY_CODE } from "@/lib/countries";
import { focusAltitude, homeAltitude } from "@/lib/globe/zoom";

type CountryFeature = Feature<Geometry, { name: string }> & { code: string | null };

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
  onSelect(code: string): void;
  /** 이름표·말풍선을 눌렀을 때. 없으면 onSelect */
  onLabelClick?(label: GlobeLabel): void;
  onFailure(reason: string): void;
}

/** OrbitControls 기본값 2.0(한 바퀴 약 30초)보다 훨씬 느리게: 한 바퀴 약 3분 */
const AUTO_ROTATE_SPEED = 0.33;

/** 시작 화면: 동아시아를 가운데 둔 전체 지구본. 고도는 영역 비율에 맞춰 지구가 다 보이게 */
const HOME_CENTER = { lat: 30, lng: 127 };
const MAX_ZOOM_OUT = 4;
const TEX = "/textures";

function loadTexture(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => new TextureLoader().load(url, resolve, undefined, reject));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export default function BriefGlobe({ selected, supported, highlighted, labels, command, autoRotate = false, onSelect, onLabelClick, onFailure }: Props) {
  const ref = useRef<GlobeMethods | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const clouds = useRef<Mesh | null>(null);
  const pending = useRef<GlobeCommand | null>(null);
  const ready = useRef(false);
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
    fetch("/data/countries-110m.json", { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`map ${r.status}`);
        return r.json();
      })
      .then((topo: Topology<{ countries: GeometryCollection<{ name: string }> }>) => {
        const fc = feature(topo, topo.objects.countries);
        setFeatures(fc.features.map((f) => ({ ...f, code: f.id != null ? (NUMERIC_TO_ALPHA2.get(String(f.id).padStart(3, "0")) ?? null) : null })));
      })
      .catch((e) => {
        if (e.name !== "AbortError") onFailure("지도 데이터를 불러오지 못했습니다.");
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
    renderer.domElement.addEventListener("webglcontextlost", (ev) => {
      ev.preventDefault();
      onFailure("WebGL 컨텍스트가 손실되었습니다.");
    });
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
    Promise.all([
      loadTexture(`${TEX}/earth-day-${small ? "2k" : "4k"}.jpg`),
      loadTexture(`${TEX}/earth-bump-2k.jpg`),
      loadTexture(`${TEX}/earth-water-2k.jpg`),
    ])
      .then(([day, bump, water]) => {
        material.map = prep(day, true);
        material.bumpMap = prep(bump);
        material.specularMap = prep(water);
        material.color.set("#ffffff");
        material.needsUpdate = true;
      })
      .catch(() => {});
    loadTexture(`${TEX}/clouds-alpha-2k.jpg`)
      .then((alpha) => {
        const mesh = new Mesh(
          new SphereGeometry(g.getGlobeRadius() * 1.006, 96, 96),
          new MeshPhongMaterial({ color: "#ffffff", alphaMap: prep(alpha), transparent: true, opacity: 0.6, depthWrite: false }),
        );
        g.scene().add(mesh);
        clouds.current = mesh;
      })
      .catch(() => {});
  }, [material, onFailure, runCommand, applyAutoRotate, home]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const tick = () => {
      if (clouds.current && !reduce) clouds.current.rotation.y += 0.00012;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const g = ref.current;
    return () => {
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
      g?.pauseAnimation();
      g?.renderer().dispose();
    };
  }, [material]);

  // 가까이 갈수록 구름을 걷어 선택한 나라가 잘 보이게
  const onZoom = useCallback((pov: { altitude: number }) => {
    const m = clouds.current?.material as MeshPhongMaterial | undefined;
    m?.setValues({ opacity: Math.max(0, Math.min(0.6, (pov.altitude - 0.35) / 1.4)) });
  }, []);

  useEffect(() => {
    if (!command) return;
    pending.current = command;
    const g = ref.current;
    if (g && ready.current) runCommand(g, command);
  }, [command, runCommand]);

  const sup = useMemo(() => new Set(supported), [supported]);
  const hot = useMemo(() => new Set(highlighted), [highlighted]);

  const cap = (f: object) => {
    const code = (f as CountryFeature).code;
    if (code && code === selected) return "rgba(56, 189, 248, 0.40)";
    if (code && code === hover) return "rgba(255, 255, 255, 0.20)";
    if (code && hot.has(code)) return "rgba(251, 191, 36, 0.30)";
    return "rgba(255, 255, 255, 0.01)";
  };
  const stroke = (f: object) => {
    const code = (f as CountryFeature).code;
    if (code && code === selected) return "rgba(125, 211, 252, 1)";
    if (code && hot.has(code)) return "rgba(252, 211, 77, 0.9)";
    if (code && sup.has(code)) return "rgba(186, 230, 253, 0.75)";
    return "rgba(255, 255, 255, 0.25)";
  };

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
    el.querySelector("button")!.addEventListener("click", (e) => {
      e.stopPropagation();
      onLabelRef.current(l);
    });
    return el;
  }, []);

  return (
    <div ref={box} className="absolute inset-0">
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
          polygonsData={features}
          polygonCapColor={cap}
          polygonSideColor={() => "rgba(0, 0, 0, 0)"}
          polygonStrokeColor={stroke}
          polygonAltitude={(f) => ((f as CountryFeature).code === selected ? 0.012 : 0.0035)}
          polygonsTransitionDuration={300}
          polygonLabel={(f) => {
            const code = (f as CountryFeature).code;
            const c = code ? COUNTRY_BY_CODE.get(code) : null;
            return c ? `<div style="padding:4px 8px;border-radius:8px;background:rgba(2,6,23,.85);color:#fff;font:600 12px Pretendard Variable,sans-serif">${c.name_ko} · ${c.name_en}</div>` : "";
          }}
          onPolygonHover={(f) => setHover((f as CountryFeature | null)?.code ?? null)}
          onPolygonClick={(f) => {
            const code = (f as CountryFeature).code;
            if (code) onSelect(code);
          }}
          htmlElementsData={labelData}
          htmlLat="lat"
          htmlLng="lng"
          htmlAltitude={0.015}
          htmlElement={makeLabel}
          htmlTransitionDuration={0}
          htmlElementVisibilityModifier={(el, visible) => {
            el.style.opacity = visible ? "1" : "0";
            el.style.pointerEvents = "none";
            const b = el.querySelector("button");
            if (b) b.style.pointerEvents = visible ? "auto" : "none";
          }}
          onZoom={onZoom}
          onGlobeReady={onReady}
        />
      )}
    </div>
  );
}
