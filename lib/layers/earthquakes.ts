// 지진 레이어: USGS 지진 피드(GeoJSON) 정리, 진앙 점 크기, 피해 범위 원(USGS ShakeMap 진도 VI 이상).

export interface Quake {
  id: string;
  mag: number;
  place: string;
  /** ISO 시각 (UTC) */
  time: string;
  lat: number;
  lng: number;
  depthKm: number;
  url: string;
  /** USGS 상세 자료(GeoJSON) 주소 — ShakeMap을 찾는 데 쓴다 */
  detail: string | null;
  /** USGS가 추정한 최대 진도(MMI). 없으면 null */
  mmi: number | null;
}

/** 피해 범위: 진도 VI(약한 피해가 시작되는 세기, USGS 기준) 이상으로 흔들렸다고 추정된 곳까지의 원 */
export interface DamageZone {
  radiusKm: number;
  minMmi: number;
  source: "USGS ShakeMap";
}

export type QuakeWithZone = Quake & { damage: DamageZone | null };

/** 피해 범위로 보는 최소 진도 */
export const DAMAGE_MMI = 6;

interface UsgsFeature {
  id: string;
  properties: { mag: number | null; place: string | null; time: number; url: string; type: string; detail?: string; mmi?: number | null };
  geometry: { coordinates: [number, number, number] };
}

/** USGS 피드 → 지진 목록(지진만, 규모 있는 것만, 큰 규모부터). 형식이 틀리면 오류 — 빈 목록으로 감추지 않는다 */
export function normalizeUsgs(feed: unknown): { items: Quake[]; generatedAt: string } {
  const f = feed as { metadata?: { generated?: number }; features?: UsgsFeature[] };
  if (!Array.isArray(f.features) || typeof f.metadata?.generated !== "number") throw new Error("USGS 지진 자료 형식이 예상과 다릅니다.");
  const items = f.features
    .filter((x) => x.properties?.type === "earthquake" && typeof x.properties.mag === "number" && Array.isArray(x.geometry?.coordinates))
    .map(
      (x): Quake => ({
        id: x.id,
        mag: x.properties.mag!,
        place: x.properties.place ?? "",
        time: new Date(x.properties.time).toISOString(),
        lat: x.geometry.coordinates[1],
        lng: x.geometry.coordinates[0],
        depthKm: x.geometry.coordinates[2],
        url: x.properties.url,
        detail: x.properties.detail ?? null,
        mmi: typeof x.properties.mmi === "number" ? x.properties.mmi : null,
      }),
    )
    .sort((a, b) => b.mag - a.mag);
  return { items, generatedAt: new Date(f.metadata.generated).toISOString() };
}

/** 진앙 점 크기(지구본 점 반지름, 도). 규모를 눈으로 비교하기 위한 크기 */
/** 진앙에서 퍼지는 물결의 최대 반경(각도). 규모가 클수록 넓게 — 분쟁 사건 점(멈춘 점)과 한눈에 구분되게 */
export function rippleRadiusDeg(mag: number): number {
  const m = Math.min(Math.max(mag, 4.5), 8.5);
  return 1 + (m - 4.5) * 0.8;
}

/** 진앙 점 아래 흰 테두리 점 (지구본 점 층에 넣는다 — 위도·경도가 없으면 위치가 NaN이 되어 마우스 판별이 깨진다) */
export const quakeHalo = <Q extends Quake>(quake: Q) => ({ halo: true as const, quake, lat: quake.lat, lng: quake.lng });

export function epicenterSize(mag: number): number {
  return 0.2 + Math.max(0, mag - 4) * 0.14;
}

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** 두 지점 사이 대원 거리(km) */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** USGS 상세 자료에서 ShakeMap 진도 등고선(cont_mmi.json) 주소. ShakeMap이 없으면 null */
export function shakemapContourUrl(detail: unknown): string | null {
  const d = detail as { properties?: { products?: { shakemap?: { contents?: Record<string, { url?: string }> }[] } } };
  return d.properties?.products?.shakemap?.[0]?.contents?.["download/cont_mmi.json"]?.url ?? null;
}

/**
 * ShakeMap 진도 등고선 → 피해 범위 반지름(km): 진도 `minMmi` 이상 선 중 진앙에서 가장 먼 점까지.
 * 그런 선이 없으면 null. 형식이 틀리면 오류.
 */
export function damageRadiusKm(lat: number, lng: number, contours: unknown, minMmi = DAMAGE_MMI): number | null {
  const fc = contours as { features?: { properties?: { value?: number }; geometry?: { type: string; coordinates: unknown } }[] };
  if (!Array.isArray(fc.features)) throw new Error("ShakeMap 진도 등고선 형식이 예상과 다릅니다.");
  let max: number | null = null;
  for (const f of fc.features) {
    if (typeof f.properties?.value !== "number" || f.properties.value < minMmi || !f.geometry) continue;
    const lines = (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates) as [number, number][][];
    for (const line of lines) for (const [x, y] of line) max = Math.max(max ?? 0, haversineKm(lat, lng, y, x));
  }
  return max;
}

/**
 * 진앙을 중심으로 반지름 `radiusKm`인 원(지구 표면 위)의 꼭짓점 [경도, 위도]. 처음과 끝이 같다.
 * 경도는 ±180°로 접지 않고 이어서 쓴다 — 날짜변경선(통가·피지 등) 근처 원이 둘로 갈라지지 않게.
 */
export function circleRing(lat: number, lng: number, radiusKm: number, steps = 72): [number, number][] {
  const d = radiusKm / R_KM;
  const φ1 = rad(lat);
  const λ1 = rad(lng);
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const θ = (2 * Math.PI * i) / steps;
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
    ring.push([deg(λ2), deg(φ2)]);
  }
  ring.push(ring[0]);
  return ring;
}
