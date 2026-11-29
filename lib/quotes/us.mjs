// 미국 주식 — Alpha Vantage 일별 시세 + 나스닥 공개 종목 목록(검색용).
// 무료 키는 하루 25회뿐이라: 종목마다 미국 장 마감 후 하루 1회만 받고, 받은 것은 파일에 저장한다.
// 파일은 이 서버의 빠른 저장소일 뿐이다: Vercel은 프로젝트 폴더에 쓸 수 없어 /tmp에 쓰고(서버마다 따로·재시작하면 사라짐),
// 쓰기에 실패해도 받은 시세는 그대로 돌려준다. 여러 서버가 함께 쓰는 캐시는 lib/quotes/service.ts가 setDailyFetcher로 붙인다.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { prevDay, isWeekend, kstToday } from './krx.mjs';

const AV_URL = process.env.AV_BASE_URL || 'https://www.alphavantage.co/query';
export const DAILY_LIMIT = Number(process.env.AV_DAILY_LIMIT) || 25;
/** 쓸 수 있는 폴더: QUOTES_DATA_DIR > Vercel이면 /tmp > 로컬은 프로젝트의 data/ */
const DATA_DIR = process.env.QUOTES_DATA_DIR || (process.env.VERCEL ? '/tmp/globebrief' : 'data');
const CACHE_DIR = join(DATA_DIR, 'us-cache');
const USAGE_FILE = join(DATA_DIR, 'av-usage.json');
const SYMBOLS_FILE = join(DATA_DIR, 'us-symbols.json');

/** 캐시 파일 쓰기. 실패해도(읽기 전용 폴더 등) 던지지 않는다 — 받은 응답을 버리지 않게 */
function safeWrite(file, text) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return true;
  } catch {
    return false;
  }
}
/** 캐시 파일 읽기. 없거나 깨졌으면 null */
function safeRead(file) {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}
const RETRY_MS = 3 * 3600e3; // 새 데이터가 아직 없을 때 다시 묻기까지
const ERROR_BACKOFF_MS = 30 * 60e3; // 오류 후 다시 묻기까지
/** 하루 호출 중 대표 지수(SPY·QQQ)·환율 몫으로 남겨 두는 수 — 개별 종목을 많이 열어도 첫 화면 시세가 비지 않게 */
export const RESERVED_FOR_BENCHMARKS = 5;

export class AvError extends Error {
  constructor(message, { hint, body } = {}) {
    super(message);
    this.hint = hint;
    this.body = body;
  }
}

// 자주 찾는 종목의 한글 이름. 검색에서 이 이름으로도 찾고, 같은 순위면 위에 올린다.
export const KOREAN_NAMES = {
  SPY: ['S&P500'], QQQ: ['나스닥100'], DIA: ['다우존스'], TQQQ: ['나스닥3배'], SOXL: ['반도체3배'],
  AAPL: ['애플'], MSFT: ['마이크로소프트'], NVDA: ['엔비디아'], AMZN: ['아마존'], GOOGL: ['구글', '알파벳'],
  GOOG: ['구글', '알파벳'], META: ['메타', '페이스북'], TSLA: ['테슬라'], AVGO: ['브로드컴'], TSM: ['TSMC', '대만반도체'],
  NFLX: ['넷플릭스'], AMD: ['AMD'], INTC: ['인텔'], PLTR: ['팔란티어'], MU: ['마이크론'], QCOM: ['퀄컴'],
  ORCL: ['오라클'], CRM: ['세일즈포스'], ADBE: ['어도비'], IBM: ['IBM'], ARM: ['ARM'], IONQ: ['아이온큐'],
  KO: ['코카콜라'], PEP: ['펩시'], MCD: ['맥도날드'], SBUX: ['스타벅스'], NKE: ['나이키'], DIS: ['디즈니'],
  WMT: ['월마트'], COST: ['코스트코'], JPM: ['JP모건'], V: ['비자'], MA: ['마스터카드'], 'BRK.B': ['버크셔해서웨이'],
  JNJ: ['존슨앤존슨'], PFE: ['화이자'], LLY: ['일라이릴리'], NVO: ['노보노디스크'], UBER: ['우버'],
  ABNB: ['에어비앤비'], COIN: ['코인베이스'],
};
const POPULAR = Object.keys(KOREAN_NAMES);

// ── 호출 수 기록 (한국 날짜 기준, 대략적인 값 — 같은 키를 다른 곳에서도 쓰면 실제보다 적게 보인다) ──
// 파일이 서버마다 따로라 여러 서버에서는 실제보다 적게 센다 — 한도 보호의 보조 수단일 뿐 (주 보호는 공유 캐시로 호출 자체를 줄이는 것)
let usageMemo = null;
function usage() {
  const u = safeRead(USAGE_FILE) ?? usageMemo ?? {};
  return u.day === kstToday() ? u : { day: kstToday(), count: 0 };
}
export const usageToday = () => ({ ...usage(), limit: DAILY_LIMIT });

// Alpha Vantage 호출은 한 줄로 세운다 — 동시에 여러 번 보내지 않고, 사이에 1.2초 쉰다
let queue = Promise.resolve();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function queued(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {}).then(() => wait(1200));
  return run;
}

async function callAv(key, params) {
  if (!key) throw new AvError('ALPHA_VANTAGE_API_KEY가 비어 있습니다.', { hint: '.env.local에 키를 넣고 서버를 다시 켜세요.' });
  const u = usage();
  if (u.count >= DAILY_LIMIT)
    throw new AvError(`오늘 Alpha Vantage 호출 ${u.count}/${DAILY_LIMIT}회를 다 썼습니다.`, { hint: '내일 다시 받아옵니다. 저장된 데이터가 있으면 그것을 보여줍니다.' });
  const url = `${AV_URL}?${new URLSearchParams({ ...params, apikey: key })}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new AvError(`네트워크 오류: ${e.message}`, { hint: '인터넷 연결을 확인하세요.' });
  }
  // 기록에 실패해도(쓸 수 없는 폴더) 받은 응답은 버리지 않는다. 파일이 안 되면 이 서버 메모리에라도 센다
  usageMemo = { day: u.day, count: u.count + 1 };
  safeWrite(USAGE_FILE, JSON.stringify(usageMemo));
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new AvError(`JSON이 아닌 응답 (HTTP ${res.status})`, { body: text.slice(0, 300) }); }
  if (body['Error Message'])
    throw new AvError(body['Error Message'], { hint: '심볼이 맞는지 확인하세요. Alpha Vantage가 지원하지 않는 종목일 수 있습니다.', body: text.slice(0, 300) });
  const info = body.Information || body.Note;
  if (info)
    throw new AvError('Alpha Vantage가 데이터를 주지 않았습니다.', {
      hint: /rate limit|requests per day/i.test(info) ? `무료 한도(하루 ${DAILY_LIMIT}회)를 넘었을 수 있습니다. 내일 다시 받아옵니다.` : '',
      body: info.slice(0, 300),
    });
  return body;
}

// ── 날짜: 미국 동부 시간 기준 ──
function etNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}${p.month}${p.day}`, hour: Number(p.hour) };
}

// NYSE 하루 전체 휴장일 (공식 일정, 2026–2027). 조기 폐장일(13:00 마감)은 거래일이라 넣지 않는다.
// 2028년 이후는 해가 바뀌기 전에 더한다 (https://www.nyse.com/markets/hours-calendars).
const NYSE_HOLIDAYS = new Set([
  '20260101', '20260119', '20260216', '20260403', '20260525', '20260619', '20260703', '20260907', '20261126', '20261225',
  '20270101', '20270118', '20270215', '20270326', '20270531', '20270618', '20270705', '20270906', '20271125', '20271224',
]);
export const isUsHoliday = (date) => NYSE_HOLIDAYS.has(date);

// 지금 받아볼 수 있어야 하는 가장 최근 거래일. 장 마감(16:00 ET) 후 여유를 두고 18:00 ET부터 그날로 친다.
// 주말과 NYSE 휴장일은 건너뛴다 (2026-11-29: 휴장일을 몰라 "그날 종가가 없다"며 Alpha Vantage를 계속 다시 불러,
// 배포에서는 서버가 새로 뜰 때마다 한도를 써서 하루 25회가 바닥나고 SPY·QQQ가 오류로 보였다).
export function expectedUsSession(now = new Date()) {
  let { date, hour } = etNow(now);
  if (hour < 18) date = prevDay(date);
  while (isWeekend(date) || isUsHoliday(date)) date = prevDay(date);
  return date;
}

// ── 일별 시세 (파일 캐시) ──
const memo = new Map(); // 심볼 → 캐시
const errorUntil = new Map(); // 심볼 → 이 시각까지 다시 묻지 않음
const lastError = new Map(); // 심볼 → 마지막 오류
const inflight = new Map(); // 심볼 → 진행 중인 요청

const cacheFile = (sym) => `${CACHE_DIR}/${sym.replace(/[^A-Z0-9.-]/g, '_')}.json`;
function loadCache(sym) {
  if (!memo.has(sym)) {
    const c = safeRead(cacheFile(sym));
    if (c) memo.set(sym, c);
  }
  return memo.get(sym) ?? null;
}
function saveCache(sym, c) {
  memo.set(sym, c);
  safeWrite(cacheFile(sym), JSON.stringify(c));
}

/**
 * 일별 시세를 실제로 받는 함수. 기본은 Alpha Vantage를 바로 부른다.
 * 웹 서버는 여러 서버가 함께 쓰는 캐시를 끼운 함수로 바꾼다(lib/quotes/service.ts) — 스크립트는 그대로.
 * (key, sym, expected) → rows. expected는 지금 있어야 할 거래일(YYYYMMDD).
 */
let dailyFetcher = (key, sym) => fetchDaily(key, sym);
export function setDailyFetcher(fn) {
  dailyFetcher = fn;
}

// sym: 주식 "AAPL" 또는 환율 "FX:USDKRW"
export async function fetchDaily(key, sym) {
  const fx = sym.startsWith('FX:');
  const params = fx
    ? { function: 'FX_DAILY', from_symbol: sym.slice(3, 6), to_symbol: sym.slice(6, 9), outputsize: 'compact' }
    : { function: 'TIME_SERIES_DAILY', symbol: sym, outputsize: 'compact' };
  const body = await queued(() => callAv(key, params));
  const ts = body[fx ? 'Time Series FX (Daily)' : 'Time Series (Daily)'];
  if (!ts) throw new AvError('응답에 일별 시세가 없습니다.', { body: JSON.stringify(body).slice(0, 300) });
  const rows = Object.entries(ts)
    .map(([d, v]) => ({
      date: d.replaceAll('-', ''), open: +v['1. open'], high: +v['2. high'], low: +v['3. low'],
      close: +v['4. close'], volume: fx ? null : +v['5. volume'],
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // 등락은 Alpha Vantage가 주지 않으므로 전날 종가로 계산한다
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1].close;
    rows[i].change = +(rows[i].close - prev).toFixed(4);
    rows[i].changePct = +((rows[i].close - prev) / prev * 100).toFixed(2);
  }
  return rows.slice(1); // 첫 줄은 등락을 모른다
}

// 캐시가 오늘 기대하는 거래일까지 있으면 그대로, 아니면 (조건이 맞을 때만) 새로 받는다.
// 받지 못하면 저장된 데이터에 warning을 붙여 돌려준다. 저장된 것도 없으면 오류.
// priority: 대표 지수·환율 (남겨 둔 호출 몫을 쓸 수 있다)
async function getRows(key, sym, { priority = false } = {}) {
  const expected = expectedUsSession();
  const cache = loadCache(sym);
  const now = Date.now();
  const fresh = cache && (cache.lastDate >= expected || cache.doneFor === expected);
  const tooSoon = cache && cache.expectedFor === expected && now - cache.fetchedAt < RETRY_MS;
  const backoff = (errorUntil.get(sym) ?? 0) > now;
  if (fresh || tooSoon) return { rows: cache.rows };
  // 오류 뒤 쉬는 동안: 저장된 시세에 계속 경고를 붙인다 (첫 요청에만 붙으면 그다음부터 옛 시세가 최신처럼 보인다)
  if (backoff && cache) return { rows: cache.rows, warning: lastError.get(sym) };
  if (backoff) throw lastError.get(sym);
  if (!priority && usage().count >= DAILY_LIMIT - RESERVED_FOR_BENCHMARKS) {
    const e = new AvError(`오늘 Alpha Vantage 호출이 얼마 남지 않아(${usage().count}/${DAILY_LIMIT}) 남은 몫은 대표 지수·환율에 씁니다.`, { hint: '내일 다시 받아옵니다.' });
    if (cache) return { rows: cache.rows, warning: e };
    throw e;
  }

  if (!inflight.has(sym)) {
    inflight.set(sym, (async () => {
      try {
        const rows = await dailyFetcher(key, sym, expected);
        const lastDate = rows.at(-1)?.date ?? '';
        const attempts = cache?.expectedFor === expected ? (cache.attempts ?? 1) + 1 : 1;
        const c = { symbol: sym, fetchedAt: Date.now(), lastDate, rows, expectedFor: expected, attempts };
        if (lastDate < expected && attempts >= 2) c.doneFor = expected; // 휴장일로 보고 다음 거래일까지 쉰다
        saveCache(sym, c);
        errorUntil.delete(sym);
        return { rows };
      } catch (e) {
        errorUntil.set(sym, Date.now() + ERROR_BACKOFF_MS);
        lastError.set(sym, e);
        if (cache) return { rows: cache.rows, warning: e };
        throw e;
      } finally {
        inflight.delete(sym);
      }
    })());
  }
  return inflight.get(sym);
}

// ── 검색용 미국 전 종목 목록 (나스닥 공개 파일, 키 불필요, 하루 1번 갱신) ──
const EXCHANGES = { A: 'NYSE American', N: 'NYSE', P: 'NYSE Arca', Z: 'Cboe BZX', V: 'IEX' };
let symbols = null; // { fetchedAt, list }

const cleanName = (n) => n
  .replace(/\s+-\s+.*$/, '')
  .replace(/\s+(Common Stock|Ordinary Shares|Common Shares|American Depositary Shares).*$/i, '')
  .replace(/\s+/g, ' ').trim();

async function downloadSymbols() {
  const get = async (f) => {
    const res = await fetch(`https://www.nasdaqtrader.com/dynamic/SymDir/${f}.txt`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    return (await res.text()).trim().split(/\r?\n/).slice(1).filter((l) => !l.startsWith('File Creation Time')).map((l) => l.split('|'));
  };
  const list = [];
  // Symbol|Security Name|Market Category|Test Issue|Financial Status|Round Lot Size|ETF|NextShares
  for (const c of await get('nasdaqlisted'))
    if (c[3] !== 'Y') list.push({ code: c[0], name: cleanName(c[1]), exchange: 'NASDAQ', etf: c[6] === 'Y' });
  // ACT Symbol|Security Name|Exchange|CQS Symbol|ETF|Round Lot Size|Test Issue|NASDAQ Symbol
  for (const c of await get('otherlisted'))
    if (c[6] !== 'Y') list.push({ code: c[0], name: cleanName(c[1]), exchange: EXCHANGES[c[2]] ?? c[2], etf: c[4] === 'Y' });
  return list.filter((s) => /^[A-Z][A-Z0-9.]*$/.test(s.code));
}

let symbolsInflight = null; // 진행 중인 다운로드 (동시 요청은 하나를 같이 기다린다)
let symbolsRetryAt = 0; // 다운로드 실패 뒤 이 시각까지 다시 받지 않는다
const SYMBOLS_RETRY_MS = 10 * 60e3;

async function ensureSymbols() {
  symbols ??= safeRead(SYMBOLS_FILE);
  const stale = !symbols || Date.now() - symbols.fetchedAt > 24 * 3600e3;
  if (stale && Date.now() >= symbolsRetryAt) {
    symbolsInflight ??= downloadSymbols()
      .then((list) => {
        symbols = { fetchedAt: Date.now(), list };
        safeWrite(SYMBOLS_FILE, JSON.stringify(symbols));
      })
      .catch((e) => {
        symbolsRetryAt = Date.now() + SYMBOLS_RETRY_MS;
        if (!symbols) throw new AvError(`미국 종목 목록을 받지 못했습니다: ${e.message}`, { hint: '인터넷 연결을 확인하세요.' });
      })
      .finally(() => {
        symbolsInflight = null;
      });
    await symbolsInflight;
  }
  if (!symbols) throw new AvError('미국 종목 목록을 받지 못했습니다 (잠시 뒤 다시 받습니다).', { hint: '인터넷 연결을 확인하세요.' });
  return symbols;
}

// 같은 목록이면 화면용 목록·이름표를 다시 만들지 않는다 (1만 2천여 종목)
let universeFor = null, universe = [], namesFor = null, names = new Map();
export async function listUsSymbols() {
  const s = await ensureSymbols();
  if (universeFor !== s) {
    universe = s.list.map((x) => {
      const rank = POPULAR.indexOf(x.code);
      return {
        id: `US:${x.code}`, market: 'US', ...x,
        aliases: KOREAN_NAMES[x.code] ?? [],
        weight: rank >= 0 ? 1e18 - rank : 0, // 같은 순위면 자주 찾는 종목을 위로
      };
    });
    universeFor = s;
  }
  return universe;
}

async function nameTable() {
  const s = await ensureSymbols();
  if (namesFor !== s) {
    names = new Map(s.list.map((x) => [x.code, x.name]));
    namesFor = s;
  }
  return names;
}

const nameOf = async (code) => {
  try { return (await nameTable()).get(code) ?? code; } catch { return code; }
};

/** 미국 상장 목록에 있는 심볼인지. 목록을 못 받으면 null (모름 — 막지 않는다) */
export async function isListedUsSymbol(code) {
  try { return (await nameTable()).has(code); } catch { return null; }
}

// ── 화면·서버에서 쓰는 함수 (krx.mjs의 findLatest·history와 같은 모양) ──
export async function usLatest(key, item) {
  const { rows, warning } = await getRows(key, item.code, { priority: !!item.priority });
  const last = rows.at(-1);
  if (!last) throw new AvError('데이터가 비어 있습니다.');
  return { ...last, name: await nameOf(item.code), code: item.code, market: 'US', ...(warning && { warning }) };
}

export async function usHistory(key, item, days = 20) {
  const { rows } = await getRows(key, item.code, { priority: !!item.priority });
  const name = await nameOf(item.code);
  return rows.slice(-days).map((r) => ({ ...r, name }));
}

// ── 환율 (예: "USDKRW") ──
export async function fxLatest(key, pair) {
  const { rows, warning } = await getRows(key, `FX:${pair}`, { priority: true });
  const last = rows.at(-1);
  if (!last) throw new AvError('데이터가 비어 있습니다.');
  return { ...last, name: `${pair.slice(0, 3)}/${pair.slice(3)}`, code: pair, market: 'FX', ...(warning && { warning }) };
}

export async function fxHistory(key, pair, days = 20) {
  const { rows } = await getRows(key, `FX:${pair}`, { priority: true });
  return rows.slice(-days);
}
