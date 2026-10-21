"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { Color, Mesh, MeshPhongMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, type Texture } from "three";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, Geometry } from "geojson";
import { NUMERIC_TO_ALPHA2, COUNTRY_BY_CODE } from "@/lib/countries";
import { focusAltitude } from "@/lib/globe/zoom";

type CountryFeature = Feature<Geometry, { name: string }> & { code: string | null };

export interface GlobeCommand {
  /** Monotonic id so repeated identical commands still fire. */
  seq: number;
  kind: "focus" | "zoomIn" | "zoomOut" | "reset" | "rotate";
  code?: string;
  dLng?: number;
}

export interface GlobeCanvasProps {
  selected: string | null;
  newsCountries: string[];
  /** Countries with articles in the active category (defined meaning, shown in the legend). */
  highlighted: string[];
  autoRotate: boolean;
  command: GlobeCommand | null;
  onSelect(code: string): void;
  onFailure(reason: string): void;
}

const HOME = { lat: 28, lng: 127, altitude: 2.35 };
const TEX = "/textures";

/** Local textures (scripts/build-textures.py): NASA Blue Marble + bump + water specular + clouds. */
function loadTexture(url: string): Promise<Texture> {
  return new Promise((resolve, reject) => new TextureLoader().load(url, resolve, undefined, reject));
}

/** WebGL-only piece; loaded via next/dynamic with ssr:false from GlobeView. */
export default function GlobeCanvas({ selected, newsCountries, highlighted, autoRotate, command, onSelect, onFailure }: GlobeCanvasProps) {
  const ref = useRef<GlobeMethods | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const clouds = useRef<Mesh | null>(null);
  /** Last camera command; replayed in onReady when it arrived before the globe existed (deep links). */
  const pending = useRef<GlobeCommand | null>(null);
  const ready = useRef(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [features, setFeatures] = useState<CountryFeature[]>([]);
  const [hover, setHover] = useState<string | null>(null);

  // Local country polygons (no CDN dependency, TRD §4.2).
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/data/countries-110m.json", { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`map ${r.status}`);
        return r.json();
      })
      .then((topo: Topology<{ countries: GeometryCollection<{ name: string }> }>) => {
        const fc = feature(topo, topo.objects.countries);
        setFeatures(
          fc.features.map((f) => ({
            ...f,
            // Unmapped polygons (no ISO numeric id) are drawn but not selectable.
            code: f.id != null ? (NUMERIC_TO_ALPHA2.get(String(f.id).padStart(3, "0")) ?? null) : null,
          })),
        );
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

  const runCommand = useCallback((g: GlobeMethods, command: GlobeCommand) => {
    const pov = g.pointOfView();
    if (command.kind === "focus" && command.code) {
      const c = COUNTRY_BY_CODE.get(command.code);
      if (c) {
        // Zoom depends on country size: small countries zoom in more (lib/globe/zoom.ts).
        const altitude = focusAltitude(c.radius_deg, { narrow: window.innerWidth < 768 });
        g.pointOfView({ lat: c.centroid[0], lng: c.centroid[1], altitude }, 1200);
      }
    } else if (command.kind === "zoomIn") g.pointOfView({ altitude: Math.max(pov.altitude * 0.7, 0.15) }, 350);
    else if (command.kind === "zoomOut") g.pointOfView({ altitude: Math.min(pov.altitude * 1.4, 4) }, 350);
    else if (command.kind === "reset") g.pointOfView(HOME, 900);
    else if (command.kind === "rotate") g.pointOfView({ lng: pov.lng + (command.dLng ?? 20) }, 450);
  }, []);

  // Earth material: shown in a deep-ocean colour until the textures arrive.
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
    g.pointOfView(HOME, 0);
    ready.current = true;
    if (pending.current) runCommand(g, pending.current);
    const c = g.controls();
    c.autoRotateSpeed = 0.3;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.minDistance = g.getGlobeRadius() * 1.12;

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    const prep = (t: Texture, srgb = false) => {
      t.anisotropy = anisotropy;
      if (srgb) t.colorSpace = SRGBColorSpace;
      return t;
    };
    // Large screens get the 4K day map; textures fail soft (the globe still works untextured).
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
          new MeshPhongMaterial({ color: "#ffffff", alphaMap: prep(alpha), transparent: true, opacity: 0.8, depthWrite: false }),
        );
        g.scene().add(mesh);
        clouds.current = mesh;
      })
      .catch(() => {});
  }, [material, onFailure, runCommand]);

  // Slow cloud drift (skipped for reduced motion) and cleanup on unmount.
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

  // Clouds fade out as the camera gets close, so the selected country stays readable.
  const onZoom = useCallback((pov: { altitude: number }) => {
    const m = clouds.current?.material as MeshPhongMaterial | undefined;
    m?.setValues({ opacity: Math.max(0, Math.min(0.8, (pov.altitude - 0.35) / 1.2)) });
  }, []);

  useEffect(() => {
    const c = ref.current?.controls();
    if (c) c.autoRotate = autoRotate;
  }, [autoRotate, features]);

  useEffect(() => {
    if (!command) return;
    pending.current = command;
    const g = ref.current;
    if (g && ready.current) runCommand(g, command);
  }, [command, runCommand]);

  const supported = useMemo(() => new Set(newsCountries), [newsCountries]);
  const hot = useMemo(() => new Set(highlighted), [highlighted]);

  // Polygons are a light overlay on the photo texture: borders + hover/selection/category tint.
  const cap = (f: object) => {
    const code = (f as CountryFeature).code;
    if (code && code === selected) return "rgba(56, 189, 248, 0.42)";
    if (code && code === hover) return "rgba(255, 255, 255, 0.22)";
    if (code && hot.has(code)) return "rgba(251, 191, 36, 0.32)";
    return "rgba(255, 255, 255, 0.01)";
  };
  const stroke = (f: object) => {
    const code = (f as CountryFeature).code;
    if (code && code === selected) return "rgba(125, 211, 252, 1)";
    if (code && hot.has(code)) return "rgba(252, 211, 77, 0.9)";
    if (code && supported.has(code)) return "rgba(186, 230, 253, 0.75)";
    return "rgba(255, 255, 255, 0.28)";
  };

  return (
    <div ref={box} className="absolute inset-0">
      {size.w > 0 && (
        <Globe
          ref={ref}
          width={size.w}
          height={size.h}
          backgroundColor="#000005"
          backgroundImageUrl={`${TEX}/night-sky.jpg`}
          globeMaterial={material}
          globeCurvatureResolution={2}
          showAtmosphere
          atmosphereColor="#6cb6ff"
          atmosphereAltitude={0.22}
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
          onZoom={onZoom}
          onGlobeReady={onReady}
        />
      )}
    </div>
  );
}
