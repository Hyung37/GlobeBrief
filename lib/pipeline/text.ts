/**
 * Evidence offsets are Unicode code point indices (TRD §8.2), matching Python str slicing.
 * JS strings are UTF-16, so always go through Array.from.
 */
export function cpLength(s: string): number {
  return Array.from(s).length;
}

export function cpSlice(s: string, start: number, end: number): string {
  return Array.from(s).slice(start, end).join("");
}

/** First occurrence of `quote` in `s`, as code point offsets. */
export function cpFind(s: string, quote: string): { start: number; end: number } | null {
  const idx = s.indexOf(quote);
  if (idx < 0 || quote.length === 0) return null;
  const start = cpLength(s.slice(0, idx));
  return { start, end: start + cpLength(quote) };
}

/** Number tokens (digits with optional separators/decimals), normalised by dropping commas. */
export function extractNumbers(s: string): string[] {
  return (s.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));
}

// Amounts written with scale units are compared by value, so "4억" (Korean) and "400 million"
// (English) are the same number, while "400 billion" is not. Mirrors services/ai/app/validate.py;
// shared cases in fixtures/number-units.json.
const AMOUNT_NUM = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const KO_UNIT = "(?:[천백][만억조]?|[만억조])";
// Groups like "4조", "6천억", "5천", "800만"; a space between groups only if another group follows;
// trailing digits ("1천681") only directly after a unit. "제1조" is an article number.
const KO_AMOUNT = new RegExp(`(?<![제\\d.,])(?:${AMOUNT_NUM}${KO_UNIT}(?: (?=${AMOUNT_NUM}${KO_UNIT}))?)+(?:${AMOUNT_NUM})?`, "g");
const KO_GROUP = new RegExp(`(${AMOUNT_NUM})([천백])?([만억조])?`, "g");
const EN_AMOUNT = new RegExp(`(${AMOUNT_NUM})\\s?(thousand|million|billion|trillion|bn|tn)(?![A-Za-z])`, "gi");
const HALF = new RegExp(`(${AMOUNT_NUM})(시간|년|개월|달|주|배)반`, "g");

const SMALL: Record<string, number> = { 천: 3, 백: 2 };
const BIG: Record<string, number> = { 만: 4, 억: 8, 조: 12 };
const EN_SCALE: Record<string, number> = { thousand: 3, million: 6, billion: 9, trillion: 12, bn: 9, tn: 12 };
const ZERO = BigInt(0);
const TEN = BigInt(10);
const MICRO = BigInt(1_000_000); // values are kept as integer millionths so Python and TS agree exactly

/** "1.5", 9 → 1.5e9 in millionths (decimals beyond 6 places are dropped). */
function micro(num: string, exp = 0): bigint {
  const [integer, fraction = ""] = num.replace(/,/g, "").split(".");
  return BigInt(integer + fraction.slice(0, 6).padEnd(6, "0")) * TEN ** BigInt(exp);
}

function formatMicro(v: bigint): string {
  const frac = (v % MICRO).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${v / MICRO}.${frac}` : `${v / MICRO}`;
}

function koAmount(text: string): bigint {
  let total = ZERO;
  let group = ZERO;
  for (const [, num, small, big] of text.matchAll(KO_GROUP)) {
    const value = small ? micro(num, SMALL[small]) : micro(num);
    if (big) {
      total += (group + value) * TEN ** BigInt(BIG[big]);
      group = ZERO;
    } else {
      group += value;
    }
  }
  return total + group;
}

/** Values of unit amounts, and the text with those amounts blanked out. */
function amounts(text: string): { values: string[]; rest: string } {
  const values: string[] = [];
  const take = (v: bigint) => {
    values.push(formatMicro(v));
    return " ";
  };
  const rest = text
    .replace(KO_AMOUNT, (m) => take(koAmount(m)))
    .replace(EN_AMOUNT, (_m, num: string, unit: string) => take(micro(num, EN_SCALE[unit.toLowerCase()])))
    .replace(HALF, (_m, num: string) => take(micro(num) + MICRO / BigInt(2)));
  return { values, rest };
}

/** Numbers a summary may use: every bare number plus the value of every unit amount. */
export function sourceNumbers(s: string): string[] {
  const folded = s.normalize("NFKC");
  return [...extractNumbers(folded), ...amounts(folded).values];
}

/** Numbers a summary states: unit amounts by value, other numbers as written. */
export function claimedNumbers(s: string): string[] {
  const { values, rest } = amounts(s.normalize("NFKC"));
  return [...values, ...extractNumbers(rest)];
}
