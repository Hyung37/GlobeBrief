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
// trailing digits ("1천681") only directly after a unit. "제1조" is an article number. A "." or ","
// blocks only after a digit (decimal/thousands), not after "..." (NFKC of "…").
const KO_AMOUNT = new RegExp(`(?<![제\\d])(?<!\\d[.,])(?:${AMOUNT_NUM}${KO_UNIT}(?: (?=${AMOUNT_NUM}${KO_UNIT}))?)+(?:${AMOUNT_NUM})?`, "g");
const KO_GROUP = new RegExp(`(${AMOUNT_NUM})([천백])?([만억조])?`, "g");
// "58 million", "$2bn", and without a space "1m", "10k".
const EN_AMOUNT = new RegExp(`(${AMOUNT_NUM})(?:\\s?(thousand|million|billion|trillion|bn|tn)|(m|k))(?![A-Za-z])`, "gi");
const HALF = new RegExp(`(${AMOUNT_NUM})(시간|년|개월|달|주|배)반`, "g");

const SMALL: Record<string, number> = { 천: 3, 백: 2 };
const BIG: Record<string, number> = { 만: 4, 억: 8, 조: 12 };
const EN_SCALE: Record<string, number> = { thousand: 3, million: 6, billion: 9, trillion: 12, bn: 9, tn: 12, m: 6, k: 3 };

// English sources often spell numbers as words that a Korean summary writes as digits
// ("October" → "10월", "third quarter" → "3분기", "five-nation" → "5개국"). These only widen
// what the source allows; a summary's own numbers are still read as digits.
const MONTHS: Record<string, number> = {
  January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7,
  August: 8, September: 9, October: 10, November: 11, December: 12,
  Jan: 1, Feb: 2, Mar: 3, Apr: 4, Jun: 6, Jul: 7, Aug: 8,
  Sept: 9, Sep: 9, Oct: 10, Nov: 11, Dec: 12,
}; // prettier-ignore
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90, hundred: 100, dozen: 12,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7,
  eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
}; // prettier-ignore
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
const UNITS = "one|two|three|four|five|six|seven|eight|nine";
// Month names are matched case-sensitively so the verb "may" is not May.
const MONTH_RE = new RegExp(`(?<![A-Za-z])(${Object.keys(MONTHS).join("|")})(?![A-Za-z])`, "g");
const WORD_RE = new RegExp(
  `(?<![A-Za-z])(?:(${TENS})-(${UNITS})|(${Object.keys(NUMBER_WORDS).join("|")}))(?:\\s+(thousand|million|billion|trillion))?(?![A-Za-z])`,
  "gi",
);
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
    .replace(EN_AMOUNT, (_m, num: string, word?: string, short?: string) =>
      take(micro(num, EN_SCALE[(word ?? short ?? "").toLowerCase()])),
    )
    .replace(HALF, (_m, num: string) => take(micro(num) + MICRO / BigInt(2)));
  return { values, rest };
}

/** Months and English number words in the source, as digits. */
function wordNumbers(text: string): string[] {
  const found = [...text.matchAll(MONTH_RE)].map((m) => String(MONTHS[m[1]]));
  for (const [, tens, units, word, scale] of text.matchAll(WORD_RE)) {
    const n = tens ? NUMBER_WORDS[tens.toLowerCase()] + NUMBER_WORDS[units.toLowerCase()] : NUMBER_WORDS[word.toLowerCase()];
    found.push(formatMicro(micro(String(n), scale ? EN_SCALE[scale.toLowerCase()] : 0)));
  }
  return found;
}

/** Numbers a summary may use: bare numbers, unit amounts by value, and English number words. */
export function sourceNumbers(s: string): string[] {
  const folded = s.normalize("NFKC");
  return [...extractNumbers(folded), ...amounts(folded).values, ...wordNumbers(folded)];
}

/** Numbers a summary states: unit amounts by value, other numbers as written. */
export function claimedNumbers(s: string): string[] {
  const { values, rest } = amounts(s.normalize("NFKC"));
  return [...values, ...extractNumbers(rest)];
}
