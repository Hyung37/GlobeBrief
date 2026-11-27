import "server-only";
// 비행기 실시간 위치(구독자 전용): OpenSky Network /states/all (전 세계 한 번 = 4크레딧).
// 서버가 정해진 주기로만 받아 모든 구독자가 나눠 쓴다 — 계정·익명 모두 15분마다.
// 누가 하루 종일 켜 둬도 하루 크레딧(계정 4,000 · 익명 400) 안에 든다 (lib/layers/flights.ts).
// 키(OPENSKY_CLIENT_ID·OPENSKY_CLIENT_SECRET)는 서버 전용. 값은 로그·응답에 쓰지 않는다.
import { ApiError } from "../api/http";
import { cached, shared } from "./cache";
import { FLIGHT_REFRESH_SEC, parseOpenSkyStates, toTuple, type FlightTuple } from "./flights";
import { UA, offline, offlineError } from "./service";

const STATES_URL = "https://opensky-network.org/api/states/all";
const TOKEN_URL = "https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token";

function credentials(): { id: string; secret: string } | null {
  const id = process.env.OPENSKY_CLIENT_ID?.trim();
  const secret = process.env.OPENSKY_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

const refreshSec = () => (credentials() ? FLIGHT_REFRESH_SEC.account : FLIGHT_REFRESH_SEC.anonymous);

/** OAuth2 client credentials 토큰 (30분 유효 — 만료 1분 전에 새로 받는다) */
let token: { value: string; until: number } | null = null;
async function accessToken(c: { id: string; secret: string }): Promise<string> {
  if (token && Date.now() < token.until) return token.value;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.id, client_secret: c.secret }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new ApiError(502, "UPSTREAM_ERROR", `OpenSky 인증에 실패했습니다 (HTTP ${res.status}). OPENSKY_CLIENT_ID·SECRET을 확인하세요.`, true);
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new ApiError(502, "UPSTREAM_ERROR", "OpenSky 인증 응답에 토큰이 없습니다.", true);
  token = { value: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 1800) - 60) * 1000 };
  return token.value;
}

export interface FlightsResponse {
  /** [id, 편명, 등록 국가, 위도, 경도, 고도(m), 속도(m/s), 방향(°), 위치 시각(유닉스 초)] — lib/layers/flights.ts fromTuple */
  items: FlightTuple[];
  source: "OpenSky Network";
  /** OpenSky 자료 시각 */
  time: string;
  /** 계정 키 사용 여부 (익명이면 갱신이 느리다) */
  access: "account" | "anonymous";
  /** 서버가 다시 받는 주기(초). 화면은 이 주기로 다시 묻고, 그 사이 위치는 예측한다 */
  refreshSec: number;
  /** OpenSky가 알려 준 남은 하루 크레딧 (모르면 null) */
  creditsRemaining: number | null;
}

class RateLimited extends ApiError {
  constructor(public waitSec: number) {
    super(429, "UPSTREAM_RATE_LIMITED", `OpenSky 하루 조회 한도를 다 썼습니다. 약 ${Math.ceil(waitSec / 60)}분 뒤에 다시 받습니다.`, true);
  }
}

const loadFlights = cached<FlightsResponse>(
  60_000, // 메모리는 짧게 — 자료 나이는 공유 캐시가 정한다 (둘 다 refreshSec면 최대 2배 오래된 자료가 남았다)
  (e) => (e instanceof RateLimited ? e.waitSec * 1000 : 60_000),
  // 모든 서버가 같은 결과를 나눠 써서 OpenSky 크레딧이 서버 수만큼 늘지 않게 (한도 초과·오류는 저장되지 않음)
  shared("layers:flights:v1", () => refreshSec(), async () => {
    const c = credentials();
    const headers: Record<string, string> = { ...UA };
    if (c) headers.Authorization = `Bearer ${await accessToken(c)}`;
    let res: Response;
    try {
      res = await fetch(STATES_URL, { headers, signal: AbortSignal.timeout(30_000), cache: "no-store" });
    } catch (e) {
      throw new ApiError(502, "UPSTREAM_ERROR", `OpenSky 비행기 자료를 받지 못했습니다 (${e instanceof Error ? e.message : e})`, true);
    }
    if (res.status === 401) token = null; // 토큰 만료 — 다음 시도에 새로 받는다
    if (res.status === 429) throw new RateLimited(Number(res.headers.get("X-Rate-Limit-Retry-After-Seconds")) || 3600);
    if (!res.ok) throw new ApiError(502, "UPSTREAM_ERROR", `OpenSky 비행기 자료를 받지 못했습니다 (HTTP ${res.status})`, true);
    let parsed: ReturnType<typeof parseOpenSkyStates>;
    try {
      parsed = parseOpenSkyStates(await res.json());
    } catch (e) {
      throw new ApiError(502, "UPSTREAM_ERROR", e instanceof Error ? e.message : String(e), true);
    }
    const remaining = Number(res.headers.get("X-Rate-Limit-Remaining"));
    return {
      items: parsed.flights.map(toTuple),
      source: "OpenSky Network",
      time: new Date(parsed.time * 1000).toISOString(),
      access: c ? "account" : "anonymous",
      refreshSec: refreshSec(),
      creditsRemaining: Number.isFinite(remaining) && res.headers.has("X-Rate-Limit-Remaining") ? remaining : null,
    };
  }),
);

/** 구독자 확인은 API 라우트가 먼저 한다 (requireSubscriber) */
export async function getFlights(): Promise<FlightsResponse> {
  if (offline()) throw offlineError();
  return loadFlights();
}
