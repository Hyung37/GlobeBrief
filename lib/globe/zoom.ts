/**
 * Camera altitude (globe radii above the surface) for focusing a country, from the angular
 * radius (degrees) of its main landmass. Smaller countries zoom in further; large ones less.
 *
 * Linear in the main landmass radius (Korea ≈ 0.35, Japan ≈ 0.7, US ≈ 2.0, Russia = max).
 * Clamped so tiny states don't zoom past the 4K texture / 110m border resolution and huge ones
 * stay in a whole-globe view.
 */
export const MIN_ALTITUDE = 0.3;
export const MAX_ALTITUDE = 2.6;

export function focusAltitude(radiusDeg: number, opts: { narrow?: boolean } = {}): number {
  const base = 0.18 + 0.075 * radiusDeg;
  // Narrow screens show less ground horizontally, so pull back a little.
  const scaled = opts.narrow ? base * 1.35 : base;
  return Math.min(MAX_ALTITUDE, Math.max(MIN_ALTITUDE, Math.round(scaled * 1000) / 1000));
}
