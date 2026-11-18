import { handler, ok } from "@/lib/api/http";
import { getSatellites } from "@/lib/layers/service";

/** 지구본 위성 레이어: CelesTrak 궤도 자료(TLE). 위치는 브라우저가 1초마다 계산한다 (서버에서 2시간 캐시) */
export const GET = handler(async () => ok(await getSatellites(), {}, { shared: true }));
