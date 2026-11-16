/**
 * Builds the globe's border file from world-atlas (ISC, Natural Earth public domain):
 *   public/data/countries-globe.json – GeoJSON of the 1:50m countries, already prepared for the globe
 *                                     (tiny islands dropped, antimeridian rings unwrapped, ~3 km
 *                                     simplification — lib/globe/borders.ts), coordinates rounded to 0.001°.
 *
 * Done once here instead of in every browser: preparing 1:50m in the page took ~0.5 s of main-thread time.
 * The selectable country list (lib/data/countries.generated.json) still comes from 110m via build-countries.ts;
 * 50m-only features (small islands and states such as Singapore) are drawn but not selectable.
 *
 * Run: npx tsx scripts/build-globe-borders.ts
 */
import fs from "node:fs";
import path from "node:path";
import { feature } from "topojson-client";
import type { MultiPolygon, Polygon, Position } from "geojson";
import type { Topology, GeometryCollection } from "topojson-specification";
import { prepareForGlobe } from "../lib/globe/borders";

const root = path.resolve(__dirname, "..");
const topo = JSON.parse(fs.readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8")) as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;
const fc = feature(topo, topo.objects.countries);

/** 0.001° ≈ 110 m — far below the 0.03° simplification, keeps the file small */
const round = (p: Position): Position => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

let points = 0;
const features = fc.features.map((f) => {
  const g = prepareForGlobe(f.geometry as Polygon | MultiPolygon);
  const coordinates =
    g.type === "Polygon" ? g.coordinates.map((r) => r.map(round)) : (g as MultiPolygon).coordinates.map((p) => p.map((r) => r.map(round)));
  points += JSON.stringify(coordinates).split("],[").length;
  return { type: "Feature", id: f.id, properties: { name: f.properties.name }, geometry: { type: g.type, coordinates } };
});

const out = path.join(root, "public/data/countries-globe.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ type: "FeatureCollection", source: "world-atlas@2 countries-50m (Natural Earth), prepared by lib/globe/borders.ts", features }));
console.log(`countries-globe.json: ${features.length} features, ~${points} points, ${Math.round(fs.statSync(out).size / 1024)} KB`);
