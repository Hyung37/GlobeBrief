import "server-only";
// 시세 API의 회원 확인 + KRX 장애 때 쓸 저장된 종가(market_bars) 읽기.
// market_bars는 승인 회원만 읽을 수 있으므로(RLS) 회원 세션 클라이언트로 읽는다.
// 시연 모드에서는 저장된 값을 쓰지 않는다 — 실제 시세 실패를 시연 데이터로 메우지 않는다 (AGENTS.md 원칙 1).
import { requireMember, type ServerClient } from "../auth/server";
import { getServerConfig } from "../config";
import { createSupabaseServerClient } from "../supabase/server";
import { SAVED_INSTRUMENTS, type SavedBars } from "./service";

function savedBarsOf(sb: ServerClient): SavedBars {
  return async (quoteId, count) => {
    const instrument = SAVED_INSTRUMENTS[quoteId];
    if (!instrument) return [];
    const { data, error } = await sb
      .from("market_bars")
      .select("trading_date,close")
      .eq("instrument_id", instrument)
      .eq("interval", "1d")
      .eq("price_basis", "close_unadjusted")
      .order("trading_date", { ascending: false })
      .limit(count);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ date: String(r.trading_date), close: Number(r.close) })).reverse();
  };
}

/** 승인 회원인지 확인하고(아니면 401·403), live면 저장된 종가 읽기 함수를 돌려준다 */
export async function requireMemberWithSavedBars(): Promise<SavedBars | undefined> {
  if (getServerConfig().mode !== "live") {
    await requireMember();
    return undefined;
  }
  const sb = await createSupabaseServerClient();
  await requireMember(sb);
  return savedBarsOf(sb);
}
