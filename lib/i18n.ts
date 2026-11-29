// 화면 표시 언어 (설정의 '표시 언어'). 지원 언어가 한국어·영어 둘뿐이라 문장마다 두 언어를 나란히 쓴다:
//   t("관심", "Watchlist")
// 한국어가 기준 문장이고 영어는 같은 뜻으로 맞춘다. 서버 오류 메시지는 한국어로 오므로 영어 화면에서는 오류 코드로 바꿔 보여 준다.
import type { Lang } from "./contracts/ai";

export type Translate = (ko: string, en: string) => string;

export const translator = (lang: Lang): Translate => (lang === "en" ? (_ko, en) => en : (ko) => ko);

/** Intl 형식(날짜·숫자)에 쓰는 지역 코드 */
export const localeOf = (lang: Lang) => (lang === "en" ? "en-US" : "ko-KR");

/** 서버 오류 코드 → 영어 문장. 없는 코드는 화면이 준 기본 문장을 쓴다. */
const EN_BY_CODE: Record<string, string> = {
  NETWORK: "Check your network connection.",
  INTERNAL: "A server error occurred.",
  CONFIG_ERROR: "The server is not configured for this feature.",
  INVALID_INPUT: "Please check what you entered.",
  INVALID_JSON: "The request was malformed.",
  INVALID_LIMIT: "The request was malformed.",
  INVALID_CURSOR: "The request was malformed.",
  UNSUPPORTED: "The request was malformed.",
  NOT_FOUND: "Not found.",
  ENTITY_NOT_FOUND: "This item can't be added.",
  FORBIDDEN: "You don't have permission to do this.",
  UNAUTHENTICATED: "Please log in.",
  DEMO_MODE: "Not available in demo mode.",
  INVALID_CREDENTIALS: "The ID or password is incorrect.",
  WRONG_PASSWORD: "The password is incorrect.",
  UNKNOWN_USERNAME: "This ID doesn't exist. Check your ID.",
  ACCOUNT_LOCKED: "Your account is locked after 3 wrong passwords. Use 'Forgot ID or password' to ask the admin for a reset.",
  TOO_MANY_ATTEMPTS: "Too many attempts. Please try again later.",
  TOO_MANY_REQUESTS: "Too many requests. Please try again later or contact the course staff directly.",
  NOT_CONFIGURED: "This feature isn't set up yet.",
  STORE_ERROR: "Couldn't save or load the request. Please try again later.",
  ALREADY_HANDLED: "This request was already handled or no longer exists.",
  TOO_MANY_SIGNUPS: "Too many sign-up requests. Please try again later.",
  PENDING_APPROVAL: "Your sign-up is waiting for admin approval. You can log in once it is approved.",
  SUBSCRIBERS_ONLY: "Available to signed-in members only.",
  ALREADY_REGISTERED: "A sign-up request with this school email or student ID already exists.",
  USERNAME_TAKEN: "This ID is already taken.",
  SIGNUP_FAILED: "Sign-up failed. Please try again later.",
  SIGNUP_NOT_CONFIGURED: "Sign-up is not configured yet.",
  DELETE_FAILED: "Couldn't delete the account. Please try again later.",
  AUTH_ERROR: "The account service did not respond. Please try again later.",
  INTEREST_LIMIT: "You can follow up to 10 topics.",
  WATCH_LIMIT: "Your watchlist is full.",
  LIMIT_REACHED: "Your watchlist is full.",
  UPSTREAM_ERROR: "The data provider did not respond. Please try again later.",
  LAYERS_OFFLINE: "External data is turned off in this environment.",
  CONFLICTS_NOT_CONFIGURED: "Conflict data isn't set up yet (UCDP access token missing).",
};

/**
 * 오류를 화면 문장으로. 한국어 화면은 서버가 준 문장을 그대로, 영어 화면은 오류 코드의 영어 문장을 쓴다.
 * `code`가 없는 오류(브라우저 오류 등)는 `fallback`을 쓴다.
 */
export function errorText(e: unknown, lang: Lang, fallback: { ko: string; en: string }): string {
  const code = typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" ? e.code : null;
  const message = e instanceof Error && e.message ? e.message : null;
  if (lang !== "en") return code && message ? message : fallback.ko;
  return (code && EN_BY_CODE[code]) ?? fallback.en;
}
