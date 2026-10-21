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
