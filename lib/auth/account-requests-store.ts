import "server-only";
// 아이디·비밀번호 찾기 요청 저장소 (표 account_requests, 서버 전용 — 관리자 키로만 읽고 쓴다). 규칙은 lib/auth/account-request.ts
import { ApiError } from "../api/http";
import type { createSupabaseAdminClient } from "../supabase/admin";
import { ACCOUNT_REQUEST_KEEP_DAYS, ACCOUNT_REQUEST_KINDS, type AccountRequestInput, type StoredAccountRequest } from "./account-request";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;
const TABLE = "account_requests";
const COLS = "id,kinds,full_name,student_id,school_email,status,created_at,handled_at";
/** 관리자 화면에 보여 줄 최대 개수 (처리 중 + 최근 처리) */
const LIST_MAX = 200;

const storeError = (where: string, message: string, ko: string) => {
  console.error(`[account-requests] ${where}`, message);
  return new ApiError(502, "STORE_ERROR", ko, true);
};

/** 처리를 기다리는 요청 수 */
export async function openRequestCount(admin: AdminClient): Promise<number> {
  const { count, error } = await admin.from(TABLE).select("id", { count: "exact", head: true }).eq("status", "open");
  if (error) throw storeError("count", error.message, "요청 수를 불러오지 못했습니다.");
  return count ?? 0;
}

/**
 * 요청 저장. 같은 학교 이메일로 처리 중인 요청이 있으면 새로 만들지 않고 찾는 것(아이디/비밀번호)만 합친다
 * (DB의 처리 중 요청 하나 규칙 — 동시에 보내도 하나만 남는다).
 */
export async function saveRequest(admin: AdminClient, r: AccountRequestInput & { userId: string | null }): Promise<void> {
  const row = { kinds: r.kinds, full_name: r.fullName, student_id: r.studentId, school_email: r.schoolEmail, user_id: r.userId };
  const ins = await admin.from(TABLE).insert(row);
  if (!ins.error) return;
  if (ins.error.code !== "23505") throw storeError("insert", ins.error.message, "요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.");
  const cur = await admin.from(TABLE).select("id,kinds").eq("school_email", r.schoolEmail).eq("status", "open").maybeSingle();
  if (cur.error || !cur.data) throw storeError("merge read", cur.error?.message ?? "missing", "요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.");
  const had = (cur.data.kinds as string[]) ?? [];
  const kinds = ACCOUNT_REQUEST_KINDS.filter((k) => had.includes(k) || r.kinds.includes(k));
  // 이름·학번은 처음 보낸 값을 그대로 둔다 (같은 이메일로 다른 사람 정보를 덮어쓰지 않게)
  const up = await admin.from(TABLE).update({ kinds }).eq("id", cur.data.id as string);
  if (up.error) throw storeError("merge", up.error.message, "요청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

/** 관리자 화면: 처리 중인 요청 전부 + 최근 처리한 요청 (최근 순) */
export async function listRequests(admin: AdminClient): Promise<StoredAccountRequest[]> {
  const { data, error } = await admin.from(TABLE).select(COLS).order("created_at", { ascending: false }).limit(LIST_MAX);
  if (error) throw storeError("list", error.message, "요청 목록을 불러오지 못했습니다.");
  return (data ?? []) as StoredAccountRequest[];
}

/** 처리 완료/처리 안 함. 이미 처리한 요청이면 false */
export async function setRequestStatus(admin: AdminClient, id: string, status: "done" | "rejected", actorId: string, now = new Date()): Promise<boolean> {
  const { data, error } = await admin
    .from(TABLE)
    .update({ status, handled_at: now.toISOString(), handled_by: actorId })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) throw storeError("status", error.message, "요청을 처리하지 못했습니다.");
  return (data ?? []).length > 0;
}

/** 접수 후 보관 기간이 지난 요청을 지운다 (처리방침: 접수 30일 뒤 삭제). 실패해도 요청 처리는 막지 않는다 */
export async function purgeOldRequests(admin: AdminClient, now = Date.now()): Promise<void> {
  const before = new Date(now - ACCOUNT_REQUEST_KEEP_DAYS * 86_400_000).toISOString();
  const { error } = await admin.from(TABLE).delete().lt("created_at", before);
  if (error) console.error("[account-requests] purge", error.message);
}
