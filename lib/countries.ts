import data from "./data/countries.generated.json";

export interface CountryBase {
  code: string;
  name_ko: string;
  name_en: string;
  /** [lat, lng] of the main landmass (scripts/build-countries.ts). */
  centroid: [number, number];
  /** Angular radius of the main landmass in degrees (drives zoom, lib/globe/zoom.ts). */
  radius_deg: number;
}

export const COUNTRY_LIST: CountryBase[] = data.countries.map((c) => ({
  code: c.code,
  name_ko: c.name_ko,
  name_en: c.name_en,
  centroid: c.centroid as [number, number],
  radius_deg: c.radius_deg,
}));

export const COUNTRY_BY_CODE = new Map(COUNTRY_LIST.map((c) => [c.code, c]));
export const NUMERIC_TO_ALPHA2 = new Map(data.countries.map((c) => [c.numeric, c.code]));

/** Region names for codes outside the 110m map (e.g. Taiwan background mentions still resolve). */
export function countryName(code: string, lang: "ko" | "en"): string {
  const c = COUNTRY_BY_CODE.get(code);
  if (c) return lang === "ko" ? c.name_ko : c.name_en;
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function searchCountries(q: string): CountryBase[] {
  const s = q.trim().toLowerCase();
  if (!s) return COUNTRY_LIST;
  return COUNTRY_LIST.filter(
    (c) => c.code.toLowerCase() === s || c.name_ko.includes(q.trim()) || c.name_en.toLowerCase().includes(s),
  );
}
