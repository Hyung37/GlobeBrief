// KRX Open API 클라이언트 — 코스피·코스닥 지수 + 관심 종목 일별 시세.
// 키는 서버(Node)에서만 쓴다. 브라우저로 내려보내지 않는다.
export const BASE_URL = process.env.KRX_BASE_URL || 'https://data-dbg.krx.co.kr/svc/apis';

// KRX 사이트의 서비스 이름 — 이용 신청 안내에 쓴다
const SERVICES = {
  'idx/kospi_dd_trd': 'KOSPI 시리즈 일별시세정보',
  'idx/kosdaq_dd_trd': 'KOSDAQ 시리즈 일별시세정보',
  'sto/stk_bydd_trd': '유가증권 일별매매정보',
  'sto/ksq_bydd_trd': '코스닥 일별매매정보',
};

// name: OutBlock_1 안에서 찾을 지수명(IDX_NM)
export const INDEXES = {
  KOSPI: { api: 'idx/kospi_dd_trd', name: '코스피', label: '코스피 (KOSPI)' },
  KOSDAQ: { api: 'idx/kosdaq_dd_trd', name: '코스닥', label: '코스닥 (KOSDAQ)' },
};

// 종목 API는 한 번 호출에 그 시장 전 종목이 온다
export const STOCK_APIS = { KOSPI: 'sto/stk_bydd_trd', KOSDAQ: 'sto/ksq_bydd_trd' };

// 삼성전자, SK하이닉스, 에코프로비엠
export const DEFAULT_STOCKS = 'KOSPI:005930,KOSPI:000660,KOSDAQ:247540';

export const indexItems = () => Object.entries(INDEXES).map(([id, v]) => ({ id, kind: 'index', ...v }));

// "시장:종목코드" → 종목 항목. 시장을 빼면 KOSPI.
export function parseStock(s) {
  const [market, code] = s.includes(':') ? s.split(':').map((x) => x.trim().toUpperCase()) : ['KOSPI', s.trim()];
  if (!STOCK_APIS[market] || !/^[0-9A-Z]{6}$/.test(code))
    throw new Error(`종목 형식 오류: "${s}" — 예: KOSPI:005930, KOSDAQ:247540`);
  return { id: `${market}:${code}`, kind: 'stock', market, code, label: code, api: STOCK_APIS[market] };
}

// 미국 종목(US:…)은 lib/items.mjs가 맡으므로 여기서는 건너뛴다
export const parseStockList = (spec) => (spec?.trim() || DEFAULT_STOCKS).split(',').map((s) => s.trim()).filter((s) => s && !/^US:/i.test(s)).map(parseStock);

// 확인할 항목 목록: 지수 2개 + KRX_STOCKS의 종목들 ("시장:종목코드", 쉼표로 구분)
export function trackedItems(spec = process.env.KRX_STOCKS) {
  return [...indexItems(), ...parseStockList(spec)];
}

export class KrxError extends Error {
  constructor(message, { status, code, hint, body } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.hint = hint;
    this.body = body;
  }
}

function hintFor(status, msg = '', api = '') {
  if (status === 401 && /key/i.test(msg))
    return 'AUTH_KEY가 틀렸거나 아직 승인 전입니다. openapi.krx.co.kr > 마이페이지 > API 인증키 신청내역에서 상태와 키를 확인하세요.';
  if (status === 401 || status === 403)
    return `키는 맞지만 이 API의 이용 신청·승인이 없습니다. openapi.krx.co.kr 서비스 목록에서 "${SERVICES[api] ?? api}"를 신청하세요.`;
  if (status === 404) return 'API 경로가 존재하지 않습니다. lib/krx.mjs의 api 값을 확인하세요.';
  if (status === 429) return '호출 한도를 넘었습니다. 잠시 후 다시 시도하거나 POLL_MINUTES를 늘리세요.';
  if (status >= 500) return 'KRX 서버 오류입니다. 잠시 후 다시 시도하세요.';
  return '';
}

const TIMEOUT_MS = 15000;
// KRX가 응답하지 않으면(시간 초과·연결 실패) 잠시 다시 부르지 않고 같은 오류를 바로 낸다.
// 그러지 않으면 화면을 열 때마다, 지수·날짜마다 15초씩 기다린다 (2026-12-03 KRX 데이터 API가 응답 없음).
export const DOWN_BACKOFF_MS = 60000;
let down = { until: 0, error: null };

// 한 API, 한 날짜의 원본 행(OutBlock_1)을 받는다. 휴장일·미갱신일이면 빈 배열.
export async function fetchDaily(key, api, basDd) {
  if (!key) throw new KrxError('KRX_API_KEY가 비어 있습니다.', { hint: '.env.local에 키를 넣고 서버를 다시 켜세요 (.env.example 참고).' });
  if (down.until > Date.now()) throw down.error;
  const url = `${BASE_URL}/${api}?basDd=${basDd}`;
  let res;
  try {
    res = await fetch(url, { headers: { AUTH_KEY: key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    const error = e?.name === 'TimeoutError'
      ? new KrxError(`KRX 서버가 ${TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다.`, { hint: 'KRX 쪽 장애일 수 있습니다. 잠시 뒤 다시 시도하세요.' })
      : new KrxError(`KRX 서버에 연결하지 못했습니다: ${e?.message ?? e}`, { hint: '인터넷 연결 또는 KRX 쪽 장애일 수 있습니다. 잠시 뒤 다시 시도하세요.' });
    down = { until: Date.now() + DOWN_BACKOFF_MS, error };
    throw error;
  }
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new KrxError(`JSON이 아닌 응답 (HTTP ${res.status})`, { status: res.status, hint: hintFor(res.status, '', api), body: text.slice(0, 300) });
  }
  if (!res.ok || (body.respCode && body.respCode !== '200')) {
    const status = Number(body.respCode) || res.status;
    throw new KrxError(`${body.respMsg || 'API 오류'} (HTTP ${res.status}, respCode ${body.respCode ?? '-'})`, {
      status, code: body.respCode, hint: hintFor(status, body.respMsg, api), body: text.slice(0, 300),
    });
  }
  return Array.isArray(body.OutBlock_1) ? body.OutBlock_1 : [];
}

const num = (v) => {
  if (v == null) return null;
  const s = String(v).trim();
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && s !== '-' && s !== '' ? n : null;
};

export function normalize(row, kind = 'index') {
  if (kind === 'stock') return {
    date: row.BAS_DD, name: row.ISU_NM, code: row.ISU_CD, market: row.MKT_NM,
    close: num(row.TDD_CLSPRC), change: num(row.CMPPREVDD_PRC), changePct: num(row.FLUC_RT),
    open: num(row.TDD_OPNPRC), high: num(row.TDD_HGPRC), low: num(row.TDD_LWPRC),
    volume: num(row.ACC_TRDVOL), value: num(row.ACC_TRDVAL), marketCap: num(row.MKTCAP),
  };
  return {
    date: row.BAS_DD, name: row.IDX_NM,
    close: num(row.CLSPRC_IDX), change: num(row.CMPPREVDD_IDX), changePct: num(row.FLUC_RT),
    open: num(row.OPNPRC_IDX), high: num(row.HGPRC_IDX), low: num(row.LWPRC_IDX),
    volume: num(row.ACC_TRDVOL), value: num(row.ACC_TRDVAL), marketCap: num(row.MKTCAP),
  };
}

// ── 날짜 (한국 시간 기준, YYYYMMDD) ──
export function kstToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now).replaceAll('-', '');
}
const toDate = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)));
const fromDate = (dt) => dt.toISOString().slice(0, 10).replaceAll('-', '');
export const prevDay = (d) => fromDate(new Date(toDate(d).getTime() - 86400000));
export const isWeekend = (d) => [0, 6].includes(toDate(d).getUTCDay());
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);

// api:날짜 → 행. 과거 데이터는 바뀌지 않으므로 계속 쓴다(호출 수 절약).
// 최근 날짜의 빈 결과는 나중에 채워질 수 있어 30초만 쓴다 — 같은 시장 종목 여러 개가 호출 한 번을 나눠 쓰는 정도.
// 하루치가 시장 전체(수백 KB)라 오래 켜진 서버에서 끝없이 쌓이지 않게 최근에 쓴 것만 남긴다(LRU).
// 같은 날짜를 동시에 여러 요청이 찾으면 호출 한 번을 같이 기다린다.
const cache = new Map();
const pendingDays = new Map();
export const MAX_CACHED_DAYS = 120;

async function rowsOn(key, api, basDd, today) {
  const ck = `${api}:${basDd}`;
  const hit = cache.get(ck);
  if (hit && hit.until > Date.now()) {
    cache.delete(ck); // 최근에 쓴 것으로 (맨 뒤로)
    cache.set(ck, hit);
    return hit.rows;
  }
  if (pendingDays.has(ck)) return pendingDays.get(ck);
  const p = fetchDaily(key, api, basDd)
    .then((rows) => {
      const permanent = rows.length || daysBetween(basDd, today) > 7;
      cache.delete(ck);
      cache.set(ck, { rows, until: permanent ? Infinity : Date.now() + 30000 });
      while (cache.size > MAX_CACHED_DAYS) cache.delete(cache.keys().next().value);
      return rows;
    })
    .finally(() => pendingDays.delete(ck));
  pendingDays.set(ck, p);
  return p;
}

export async function fetchItemOn(key, item, basDd, { today = kstToday(), allowMissing = false } = {}) {
  const rows = await rowsOn(key, item.api, basDd, today);
  if (!rows.length) return null;
  if (item.kind === 'stock') {
    const row = rows.find((r) => r.ISU_CD === item.code);
    if (!row && allowMissing) return null; // 최근 상장 종목의 상장 전 날짜
    if (!row) throw new KrxError(`${basDd} ${item.market} 데이터에 종목코드 ${item.code}가 없습니다.`, {
      hint: '종목코드와 시장(KOSPI/KOSDAQ) 구분이 맞는지 확인하세요.',
    });
    return normalize(row, 'stock');
  }
  // 이름이 바뀌면 다른 지수(첫 줄)를 코스피라고 보여 주지 않고 알린다
  const row = rows.find((r) => r.IDX_NM === item.name);
  if (!row) throw new KrxError(`${basDd} 지수 데이터에 "${item.name}"이 없습니다.`, { hint: 'KRX 지수 이름이 바뀌었는지 확인하세요 (lib/quotes/krx.mjs INDEXES).' });
  return { ...normalize(row), seriesCount: rows.length };
}

// 오늘부터 거꾸로 찾아 데이터가 있는 가장 최근 거래일. 주말은 호출하지 않는다.
export async function findLatest(key, item, { maxLookback = 10, today = kstToday() } = {}) {
  const tried = [];
  let d = today;
  for (let i = 0; i <= maxLookback; i++, d = prevDay(d)) {
    if (isWeekend(d)) continue;
    tried.push(d);
    const row = await fetchItemOn(key, item, d, { today });
    if (row) return { ...row, tried };
  }
  return { date: null, tried };
}

// 검색용 전 종목 목록 — 시장별 가장 최근 거래일 데이터에서 만든다.
// 승인 안 된 시장은 errors에 담고 나머지 시장 종목은 그대로 돌려준다.
export async function listStocks(key, { maxLookback = 10, today = kstToday() } = {}) {
  const stocks = [], errors = [];
  for (const [market, api] of Object.entries(STOCK_APIS)) {
    try {
      let rows = [];
      for (let i = 0, d = today; i <= maxLookback && !rows.length; i++, d = prevDay(d))
        if (!isWeekend(d)) rows = await rowsOn(key, api, d, today);
      for (const r of rows) {
        const s = normalize(r, 'stock');
        stocks.push({ id: `${market}:${s.code}`, market, code: s.code, name: s.name, date: s.date, close: s.close, changePct: s.changePct, marketCap: s.marketCap });
      }
    } catch (e) {
      errors.push({ market, error: e });
    }
  }
  return { stocks, errors };
}

// 최근 N거래일 (오래된 것 → 최신 순)
export async function history(key, item, days = 20, { today = kstToday() } = {}) {
  // 필요한 날짜를 4개씩 동시에 미리 받아 둔다 (시장 전체 응답이라 한 번에 1~2초씩 걸린다)
  const dates = [];
  for (let d = today; dates.length < days + 3; d = prevDay(d)) if (!isWeekend(d)) dates.push(d);
  for (let i = 0; i < dates.length; i += 4)
    await Promise.all(dates.slice(i, i + 4).map((d) => rowsOn(key, item.api, d, today)));

  const out = [];
  let d = today;
  for (let i = 0; i < days * 2 + 10 && out.length < days; i++, d = prevDay(d)) {
    if (isWeekend(d)) continue;
    const row = await fetchItemOn(key, item, d, { today, allowMissing: out.length > 0 });
    if (row) out.push(row);
  }
  return out.reverse();
}
