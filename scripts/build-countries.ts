/**
 * Generates the local globe assets from world-atlas (ISC, Natural Earth public domain):
 *   public/data/countries-110m.json  – TopoJSON copied verbatim
 *   lib/data/countries.generated.json – ISO alpha-2, names (ko/en via ICU), centroid
 *   public/flags/XX.svg              – 3:2 flags from country-flag-icons (MIT)
 *
 * Mapping rule: polygons without an ISO numeric id (N. Cyprus, Somaliland, Kosovo)
 * or whose numeric id has no alpha-2 are drawn but not selectable. See docs/DATA_SOURCES.md.
 *
 * Run: npx tsx scripts/build-countries.ts
 */
import fs from "node:fs";
import path from "node:path";
import { feature } from "topojson-client";
import { geoArea, geoCentroid, geoDistance } from "d3-geo";
import type { Feature, MultiPolygon, Polygon, Position } from "geojson";
import countries from "i18n-iso-countries";
import type { Topology, GeometryCollection } from "topojson-specification";

const root = path.resolve(__dirname, "..");
const topoPath = require.resolve("world-atlas/countries-110m.json");
const topo = JSON.parse(fs.readFileSync(topoPath, "utf8")) as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;

const ko = new Intl.DisplayNames(["ko"], { type: "region" });
const en = new Intl.DisplayNames(["en"], { type: "region" });
const fc = feature(topo, topo.objects.countries);

const out: Array<{
  code: string;
  numeric: string;
  name_ko: string;
  name_en: string;
  /** [lat, lng] centroid of the main landmass (largest polygon), used as the camera target. */
  centroid: [number, number];
  /** Angular radius (degrees) covering the main landmass; drives zoom level. */
  radius_deg: number;
}> = [];

/** Largest polygon by spherical area, so overseas parts (Alaska, Svalbard, French Guiana) don't skew focus. */
function mainPolygon(f: Feature): Polygon {
  const g = f.geometry as Polygon | MultiPolygon;
  if (g.type === "Polygon") return g;
  const polys: Polygon[] = g.coordinates.map((coordinates) => ({ type: "Polygon", coordinates }));
  return polys.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a));
}
const unmapped: string[] = [];

for (const f of fc.features) {
  const numeric = f.id == null ? null : String(f.id).padStart(3, "0");
  const code = numeric ? countries.numericToAlpha2(numeric) : undefined;
  if (!numeric || !code) {
    unmapped.push(f.properties?.name ?? "?");
    continue;
  }
  const main = mainPolygon(f);
  const [lng, lat] = geoCentroid(main);
  const ring: Position[] = main.coordinates[0];
  const radius = Math.max(...ring.map((p) => geoDistance([lng, lat], [p[0], p[1]]))) * (180 / Math.PI);
  out.push({
    code,
    numeric,
    name_ko: ko.of(code) ?? f.properties.name,
    name_en: en.of(code) ?? f.properties.name,
    centroid: [Math.round(lat * 100) / 100, Math.round(lng * 100) / 100],
    radius_deg: Math.round(radius * 100) / 100,
  });
}
out.sort((a, b) => a.name_en.localeCompare(b.name_en));

fs.mkdirSync(path.join(root, "public/data"), { recursive: true });
fs.mkdirSync(path.join(root, "lib/data"), { recursive: true });
fs.copyFileSync(topoPath, path.join(root, "public/data/countries-110m.json"));
fs.writeFileSync(
  path.join(root, "lib/data/countries.generated.json"),
  JSON.stringify({ source: "world-atlas@2 countries-110m (Natural Earth)", unmapped, countries: out }, null, 1),
);
// The package exports map hides raw SVGs from require.resolve, so read the folder directly.
const flagSrc = path.join(root, "node_modules/country-flag-icons/3x2");
fs.mkdirSync(path.join(root, "public/flags"), { recursive: true });
let flags = 0;
for (const f of fs.readdirSync(flagSrc)) {
  if (/^[A-Z]{2}\.svg$/.test(f)) {
    fs.copyFileSync(path.join(flagSrc, f), path.join(root, "public/flags", f));
    flags++;
  }
}
console.log(`flags: ${flags}`);
console.log(`countries: ${out.length}, unmapped: ${unmapped.join(", ")}`);
