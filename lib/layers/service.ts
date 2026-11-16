import "server-only";
// 지구본 레이어 자료를 서버에서 받아 메모리에 캐시한다. 모든 사용자가 같은 결과를 나눠 써서
// 사용자가 늘어도 외부 호출 수가 늘지 않는다. 실패하면 오류를 그대로 알린다(가짜 값 없음).
import { ApiError } from "../api/http";
import { DAMAGE_MMI, damageRadiusKm, normalizeUsgs, shakemapContourUrl, type DamageZone, type Quake, type QuakeWithZone } from "./earthquakes";
import { parseTle, satelliteLabel, type TleRecord } from "./satellites";

/** LAYERS_OFFLINE=1: 외부 자료를 부르지 않는다 (E2E·오프라인 시연. TRD §14.2 "E2E는 외부 호출 없음") */
const offline = () => process.env.LAYERS_OFFLINE === "1";
const offlineError = () => new ApiError(503, "LAYERS_OFFLINE", "외부 자료 조회를 끈 환경입니다 (LAYERS_OFFLINE=1)");

const UA = { "User-Agent": "GlobeBrief/0.1 (student project)" };

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** 성공한 결과를 `ttl` 동안 쓰고, 실패하면 `retryAfter` 동안 같은 오류를 돌려줘 외부 서비스를 두드리지 않는다 */
function cached<T>(ttl: number, retryAfter: number, load: () => Promise<T>) {
  let hit: { at: number; value: T } | null = null;
  let miss: { at: number; error: unknown } | null = null;
  let inflight: Promise<T> | null = null;
  return async (): Promise<T> => {
    const now = Date.now();
    if (hit && now - hit.at < ttl) return hit.value;
    if (miss && now - miss.at < retryAfter) throw miss.error;
    inflight ??= load()
      .then((value) => {
        hit = { at: Date.now(), value };
        miss = null;
        return value;
      })
      .catch((error) => {
        miss = { at: Date.now(), error };
        throw error;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  };
}

// ── 지진: USGS 규모 4.5 이상, 최근 7일 (10분마다) ─────────────────────────────
export const EARTHQUAKE_FEED = { url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson", label: "규모 4.5 이상 · 최근 7일" };

export interface EarthquakesResponse {
  items: QuakeWithZone[];
  source: "USGS";
  feed: string;
  /** USGS가 자료를 만든 시각 */
  generatedAt: string;
  /** 최대 진도 VI 이상인데 ShakeMap을 못 받아 피해 범위를 못 그린 지진 (감추지 않고 알린다) */
  zoneErrors: { id: string; place: string; message: string }[];
}

/** 피해 범위를 계산할 최대 지진 수 (한 주에 보통 몇 건) — 외부 호출이 늘지 않게 상한 */
const MAX_ZONES = 20;
/** 같은 지진의 ShakeMap은 거의 바뀌지 않으므로 1시간 동안 다시 받지 않는다 */
const zoneCache = new Map<string, { at: number; zone: DamageZone | null }>();
const ZONE_TTL = 3600_000;

async function damageZone(q: Quake): Promise<DamageZone | null> {
  const hit = zoneCache.get(q.id);
  if (hit && Date.now() - hit.at < ZONE_TTL) return hit.zone;
  if (!q.detail) throw new Error("상세 자료 주소 없음");
  const url = shakemapContourUrl(JSON.parse(await fetchText(q.detail)));
  if (!url) throw new Error("ShakeMap 없음");
  const radiusKm = damageRadiusKm(q.lat, q.lng, JSON.parse(await fetchText(url)), DAMAGE_MMI);
  const zone: DamageZone | null = radiusKm == null ? null : { radiusKm, minMmi: DAMAGE_MMI, source: "USGS ShakeMap" };
  zoneCache.set(q.id, { at: Date.now(), zone });
  return zone;
}

const loadEarthquakes = cached<EarthquakesResponse>(10 * 60_000, 2 * 60_000, async () => {
  let body: unknown;
  try {
    body = JSON.parse(await fetchText(EARTHQUAKE_FEED.url));
  } catch (e) {
    throw new ApiError(502, "UPSTREAM_ERROR", `USGS 지진 자료를 받지 못했습니다 (${e instanceof Error ? e.message : e})`, true);
  }
  let parsed: ReturnType<typeof normalizeUsgs>;
  try {
    parsed = normalizeUsgs(body);
  } catch (e) {
    throw new ApiError(502, "UPSTREAM_ERROR", e instanceof Error ? e.message : String(e), true);
  }
  // 최대 진도 VI 이상(USGS 추정)인 지진만 ShakeMap으로 피해 범위를 계산한다
  const strong = parsed.items.filter((q) => (q.mmi ?? 0) >= DAMAGE_MMI).slice(0, MAX_ZONES);
  // 시간이 지난 피해 범위 기록은 지워 서버 메모리에 계속 쌓이지 않게
  const now = Date.now();
  for (const [id, z] of zoneCache) if (now - z.at >= ZONE_TTL) zoneCache.delete(id);
  const zones = await Promise.allSettled(strong.map(damageZone));
  const byId = new Map<string, DamageZone | null>();
  const zoneErrors: EarthquakesResponse["zoneErrors"] = [];
  zones.forEach((r, i) => {
    if (r.status === "fulfilled") byId.set(strong[i].id, r.value);
    else zoneErrors.push({ id: strong[i].id, place: strong[i].place, message: r.reason instanceof Error ? r.reason.message : String(r.reason) });
  });
  return {
    items: parsed.items.map((q) => ({ ...q, damage: byId.get(q.id) ?? null })),
    source: "USGS",
    feed: EARTHQUAKE_FEED.label,
    generatedAt: parsed.generatedAt,
    zoneErrors,
  };
});

export async function getEarthquakes(): Promise<EarthquakesResponse> {
  if (offline()) throw offlineError();
  return loadEarthquakes();
}

// ── 위성: CelesTrak 궤도 자료 (2시간마다 — CelesTrak은 같은 자료를 자주 받지 말라고 안내) ──
const SATELLITE_QUERIES = [
  { label: "국제우주정거장", query: "CATNR=25544" },
  { label: "톈궁 우주정거장", query: "CATNR=48274" },
  { label: "허블 우주망원경", query: "CATNR=20580" },
  { label: "한국 위성(아리랑·천리안)", query: "NAME=KOMPSAT" },
];

export interface SatelliteItem extends TleRecord {
  label: string;
}

export interface SatellitesResponse {
  items: SatelliteItem[];
  source: "CelesTrak";
  fetchedAt: string;
  /** 일부 묶음만 실패하면 받은 것은 보여주고 실패한 묶음을 알린다 */
  errors: { group: string; message: string }[];
}

const loadSatellites = cached<SatellitesResponse>(2 * 3600_000, 5 * 60_000, async () => {
  const results = await Promise.allSettled(
    SATELLITE_QUERIES.map(async (q) => parseTle(await fetchText(`https://celestrak.org/NORAD/elements/gp.php?${q.query}&FORMAT=TLE`))),
  );
  const items: SatelliteItem[] = [];
  const errors: SatellitesResponse["errors"] = [];
  const seen = new Set<number>();
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      errors.push({ group: SATELLITE_QUERIES[i].label, message: r.reason instanceof Error ? r.reason.message : String(r.reason) });
      return;
    }
    for (const t of r.value) {
      if (seen.has(t.norad)) continue;
      seen.add(t.norad);
      items.push({ ...t, label: satelliteLabel(t.name) });
    }
  });
  if (!items.length)
    throw new ApiError(502, "UPSTREAM_ERROR", `CelesTrak 위성 궤도 자료를 받지 못했습니다 (${errors.map((e) => e.message).join(", ") || "자료 없음"})`, true);
  return { items, source: "CelesTrak", fetchedAt: new Date().toISOString(), errors };
});

export async function getSatellites(): Promise<SatellitesResponse> {
  if (offline()) throw offlineError();
  return loadSatellites();
}
