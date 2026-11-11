// 종목 검색 — 브라우저와 Node 양쪽에서 쓴다.
// 맞추는 방식: 이름 부분 일치(하이닉), 초성(ㅅㅅㅈㅈ), 줄임말(삼전 → 삼성전자),
// 입력 중인 마지막 글자(삼서 → 삼성, 에콮 → 에코프로), 종목코드(2475).

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
// 받침 번호 → 다음 글자의 초성이 될 수 있는 홑받침 (겹받침은 빈 문자열)
const JONG_TO_CHO = ['', 'ㄱ', 'ㄲ', '', 'ㄴ', '', '', 'ㄷ', 'ㄹ', '', '', '', '', '', '', '', 'ㅁ', 'ㅂ', '', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const BASE = 0xac00;
const isSyl = (c) => c >= '가' && c <= '힣';
const choOf = (c) => (isSyl(c) ? CHO[Math.floor((c.charCodeAt(0) - BASE) / 588)] : c);
const stemOf = (c) => Math.floor((c.charCodeAt(0) - BASE) / 28); // 초성+중성
const jongOf = (c) => (c.charCodeAt(0) - BASE) % 28;

// 토큰 = 이름 한 글자를 받아 맞는지 판단하는 함수
const exact = (q) => (n) => n === q;
const initial = (q) => (n) => choOf(n) === q; // ㅅ → 삼, 성
const sameStem = (q) => (n) => isSyl(n) && stemOf(n) === stemOf(q); // 서 → 서, 성, 섬

// 검색어 → 토큰 목록 후보들. 마지막 글자는 아직 입력 중일 수 있어 후보가 여러 개다.
function tokenLists(q) {
  const chars = [...q];
  const tok = (c) => (CHO.includes(c) ? initial(c) : exact(c));
  const head = chars.slice(0, -1).map(tok);
  const last = chars.at(-1);
  if (!isSyl(last)) return [[...head, tok(last)]];
  if (jongOf(last) === 0) return [[...head, sameStem(last)]];
  const lists = [[...head, exact(last)]];
  const next = JONG_TO_CHO[jongOf(last)];
  if (next) lists.push([...head, sameStem(last), initial(next)]); // 콮 → 코 + ㅍ…
  return lists;
}

function consecutive(n, toks) {
  for (let s = 0; s + toks.length <= n.length; s++)
    if (toks.every((t, k) => t(n[s + k]))) return toks.map((_, k) => s + k);
  return null;
}

function subsequence(n, toks) {
  const idx = [];
  for (let i = 0; i < n.length && idx.length < toks.length; i++) if (toks[idx.length](n[i])) idx.push(i);
  return idx.length === toks.length ? idx : null;
}

const cmp = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

export const normalizeQuery = (q) => q.toLowerCase().replace(/\s+/g, '');

// stocks: [{ name, code, aliases?, weight?, marketCap?, ... }] → 검색에 쓸 형태로 한 번만 바꿔 둔다
// aliases: 다른 이름(예: AAPL의 "애플"). weight/marketCap: 같은 순위일 때 클수록 위.
export const prepare = (stocks) => stocks.map((s) => ({
  ...s,
  fields: [s.name, ...(s.aliases ?? [])].map((text) => ({ text, chars: [...normalizeQuery(text)] })),
  codeLower: s.code.toLowerCase(),
}));

// 결과: 가까운 순 limit개.
// hit: 맞은 곳 — 0이면 이름, 1 이상이면 aliases[hit-1], -1이면 종목코드. highlight: 그 글자들의 위치
export function search(prepared, query, limit = 10) {
  const q = normalizeQuery(query);
  if (!q) return [];
  const lists = tokenLists(q);
  const digits = /^\d+$/.test(q); // 숫자는 줄임말 맞추기를 하지 않는다 (엉뚱한 숫자가 걸린다)
  const found = [];
  for (const s of prepared) {
    let best = null;
    // 순위: [단계, 시작 위치, 맞은 구간 길이] — 작을수록 위
    const consider = (tier, idx, hit) => {
      const key = [tier, idx[0] ?? 0, idx.length ? idx.at(-1) - idx[0] : 0];
      if (!best || cmp(key, best.key) < 0) best = { key, idx, hit };
    };
    if (s.codeLower === q) consider(0, [], -1);
    else if (s.codeLower.startsWith(q)) consider(1, [], -1);
    else if (digits && s.code.includes(q)) consider(2, [], -1);
    s.fields.forEach(({ chars }, hit) => {
      if (chars.join('') === q) return consider(0, chars.map((_, i) => i), hit);
      for (const toks of lists) {
        const c = consecutive(chars, toks);
        if (c) { consider(c[0] === 0 ? 1 : 2, c, hit); continue; }
        if (toks.length < 2 || digits) continue;
        const sub = subsequence(chars, toks);
        if (sub) consider(sub[0] === 0 ? 3 : 4, sub, hit);
      }
    });
    if (best) found.push({ s, ...best });
  }
  const weight = (s) => s.weight ?? s.marketCap ?? 0;
  return found
    .sort((a, b) => cmp(a.key, b.key) || weight(b.s) - weight(a.s) || a.s.fields[0].chars.length - b.s.fields[0].chars.length)
    .slice(0, limit)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 검색용 내부 필드는 결과에서 뺀다
    .map(({ s: { fields, codeLower, ...rest }, idx, hit }) => ({ ...rest, hit, highlight: idx }));
}
