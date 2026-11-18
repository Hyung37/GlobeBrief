import { handler, ok } from "@/lib/api/http";
import { getEarthquakes } from "@/lib/layers/service";

/** 지구본 지진 레이어: USGS 규모 4.5 이상, 최근 7일 (서버에서 10분 캐시) */
export const GET = handler(async () => ok(await getEarthquakes(), {}, { shared: true }));
