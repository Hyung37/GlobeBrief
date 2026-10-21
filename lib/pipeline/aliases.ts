import type { Entity } from "../contracts/domain";

/**
 * Alias normalisation and the keyword baseline (evaluation method A, PRD §11).
 * Latin aliases match on word boundaries so "Samsung" never matches "Samsung Electronics"
 * unless "Samsung" itself is a registered alias. Aliases are not globally unique: one alias
 * may point at several entities, and the caller must disambiguate by context.
 */
export function normalizeAlias(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/[\s·.\-_,()]+/g, " ").trim();
}

const HANGUL_OR_CJK = /[぀-ヿ㐀-鿿가-힯]/;

function aliasRegex(alias: string): RegExp {
  const escaped = normalizeAlias(alias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Korean/Japanese have no spaces between words and particles (삼성전자는), so match as substring.
  return HANGUL_OR_CJK.test(alias) ? new RegExp(escaped, "u") : new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u");
}

export function keywordMatches(text: string, entities: Entity[]): string[] {
  const hay = normalizeAlias(text);
  const hits: string[] = [];
  for (const e of entities) {
    const names = [e.name.ko, e.name.en, ...e.aliases];
    if (names.some((n) => n && aliasRegex(n).test(hay))) hits.push(e.id);
  }
  return hits;
}
