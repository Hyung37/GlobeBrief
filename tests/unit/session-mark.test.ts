import { describe, expect, it } from "vitest";
import {
  IDLE_LIMIT_SEC,
  idleLimitSec,
  markMaxAgeSec,
  readMark,
  sessionVerdict,
  TOUCH_EVERY_SEC,
  writeMark,
  type SessionMark,
} from "@/lib/auth/session-mark";

const H = 3600;
const D = 86400;
const now = 1_800_000_000;
const mark = (o: Partial<SessionMark> = {}): SessionMark => ({ remember: false, admin: false, seen: now, ...o });

describe("로그인 유지 기간 (오래 안 쓰면 로그아웃 — 2026-11-27)", () => {
  it("기본 12시간, '로그인 상태 유지' 30일, 관리자는 유지를 골라도 8시간", () => {
    expect(IDLE_LIMIT_SEC).toEqual({ normal: 12 * H, remember: 30 * D, admin: 8 * H });
    expect(idleLimitSec(mark())).toBe(12 * H);
    expect(idleLimitSec(mark({ remember: true }))).toBe(30 * D);
    expect(idleLimitSec(mark({ admin: true }))).toBe(8 * H);
    expect(idleLimitSec(mark({ admin: true, remember: true }))).toBe(8 * H);
  });

  it("마지막 사용 후 한도를 넘으면 로그아웃, 한도 안이면 유지", () => {
    expect(sessionVerdict(mark({ seen: now - 12 * H }), now)).not.toBe("expired");
    expect(sessionVerdict(mark({ seen: now - 12 * H - 1 }), now)).toBe("expired");
    expect(sessionVerdict(mark({ remember: true, seen: now - 29 * D }), now)).not.toBe("expired");
    expect(sessionVerdict(mark({ remember: true, seen: now - 30 * D - 1 }), now)).toBe("expired");
    expect(sessionVerdict(mark({ admin: true, remember: true, seen: now - 8 * H - 1 }), now)).toBe("expired");
  });

  it("표시가 없으면(이 규칙 이전 로그인, 브라우저를 닫아 지워짐) 로그아웃", () => {
    expect(sessionVerdict(null, now)).toBe("expired");
  });

  it("사용 시각은 몇 분마다만 고친다 (요청마다 쿠키를 다시 쓰지 않게)", () => {
    expect(sessionVerdict(mark({ seen: now - 10 }), now)).toBe("ok");
    expect(sessionVerdict(mark({ seen: now - TOUCH_EVERY_SEC }), now)).toBe("touch");
  });

  it("미래 시각(조작·시계 오류)은 로그아웃", () => {
    expect(sessionVerdict(mark({ seen: now + D }), now)).toBe("expired");
  });

  it("쿠키 수명: 상태 유지(관리자 제외)만 브라우저를 닫아도 남고, 나머지는 브라우저를 닫으면 사라진다", () => {
    expect(markMaxAgeSec(mark({ remember: true }))).toBe(30 * D);
    expect(markMaxAgeSec(mark())).toBeUndefined();
    expect(markMaxAgeSec(mark({ remember: true, admin: true }))).toBeUndefined();
  });
});

describe("서명된 쿠키 값 (고쳐 쓰면 무효 → 로그아웃)", () => {
  const secret = "test-secret-not-real";
  it("쓴 값을 그대로 읽는다", async () => {
    const m = mark({ remember: true, seen: now - 100 });
    expect(await readMark(await writeMark(m, secret), secret)).toEqual(m);
  });
  it("내용·서명을 고치거나 다른 비밀값으로 서명하면 null", async () => {
    const v = await writeMark(mark(), secret);
    const [payload, sig] = v.split(".");
    const forged = Buffer.from(JSON.stringify({ r: 1, a: 0, s: now })).toString("base64url");
    expect(await readMark(`${forged}.${sig}`, secret)).toBeNull();
    expect(await readMark(`${payload}.${sig.slice(0, -2)}xx`, secret)).toBeNull();
    expect(await readMark(v, "other-secret")).toBeNull();
    expect(await readMark("garbage", secret)).toBeNull();
    expect(await readMark(undefined, secret)).toBeNull();
  });
});
