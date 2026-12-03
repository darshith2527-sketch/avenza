/**
 * Pure layout maths for the arena — no Three.js scene objects, so it is easy
 * to reason about and tweak.
 *
 * The bowl is a "squircle" (superellipse, n = 4): a rounded rectangle that
 * follows a basketball court's shape better than an ellipse. Every row of seats
 * is a squircle a little larger and a little higher than the one before.
 */

export type TierId = 'lower' | 'suites' | 'upper';

export interface TierSpec {
  id: TierId;
  rows: number;
  /** Half-width (x) and half-depth (z) of the first row. */
  a0: number;
  b0: number;
  /** Growth of a/b per row, and height of row 0 / rise per row. */
  rowStep: number;
  y0: number;
  rise: number;
  sections: number;
  /** Rotates section boundaries so section 1 is centred on +x. */
  firstSectionNumber: number;
}

export const TIERS: TierSpec[] = [
  { id: 'lower', rows: 14, a0: 19.5, b0: 13, rowStep: 0.9, y0: 0.7, rise: 0.42, sections: 16, firstSectionNumber: 101 },
  { id: 'suites', rows: 2, a0: 33.2, b0: 26.6, rowStep: 1.1, y0: 8.6, rise: 0.35, sections: 4, firstSectionNumber: 1 },
  { id: 'upper', rows: 16, a0: 37.4, b0: 30.8, rowStep: 0.86, y0: 12.4, rise: 0.56, sections: 22, firstSectionNumber: 201 },
];

export const SEAT_SPACING = 0.62;
/** Fraction of each section's angular width left empty at both ends, for aisles. */
export const AISLE_FRACTION = 0.03;

export function squircle(theta: number, a: number, b: number): [number, number] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [a * Math.sign(c) * Math.sqrt(Math.abs(c)), b * Math.sign(s) * Math.sqrt(Math.abs(s))];
}

export interface RowSample {
  x: number;
  z: number;
  theta: number;
  /** Cumulative arc length from theta = 0. */
  s: number;
}

/** Points along a squircle with their arc length, for even spacing. */
export function sampleSquircle(a: number, b: number, n = 960): RowSample[] {
  const out: RowSample[] = [];
  let s = 0;
  let prev: [number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const theta = (i / n) * Math.PI * 2;
    const p = squircle(theta, a, b);
    if (prev) s += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    out.push({ x: p[0], z: p[1], theta, s });
    prev = p;
  }
  return out;
}

/** Interpolated sample at arc length s. */
export function atLength(samples: RowSample[], s: number): RowSample {
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s < s) lo = mid;
    else hi = mid;
  }
  const A = samples[lo];
  const B = samples[hi];
  const t = B.s === A.s ? 0 : (s - A.s) / (B.s - A.s);
  return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, theta: A.theta + (B.theta - A.theta) * t, s };
}

export function sectorWidth(tier: TierSpec): number {
  return (Math.PI * 2) / tier.sections;
}

/** Section index for an angle, with sections centred so index 0 straddles +x. */
export function sectionIndexAt(tier: TierSpec, theta: number): { index: number; frac: number } {
  const w = sectorWidth(tier);
  const shifted = (theta + w / 2 + Math.PI * 2) % (Math.PI * 2);
  const index = Math.floor(shifted / w);
  return { index, frac: shifted / w - index };
}

export function sectionMidAngle(tier: TierSpec, index: number): number {
  return index * sectorWidth(tier);
}

export function rowRadii(tier: TierSpec, row: number) {
  return { a: tier.a0 + row * tier.rowStep, b: tier.b0 + row * tier.rowStep, y: tier.y0 + row * tier.rise };
}

const SUITE_NAMES = ['East', 'North', 'West', 'South'];

export function sectionName(tier: TierSpec, index: number): string {
  if (tier.id === 'suites') return `Premier Suites ${SUITE_NAMES[index]}`;
  return `Section ${tier.firstSectionNumber + index}`;
}

/**
 * Starting price per section. Sideline sections (facing the long side of the
 * court) cost more than corners and ends — the same pattern real venues use.
 */
export function sectionPrice(tier: TierSpec, index: number): number {
  if (tier.id === 'suites') return 480;
  const theta = sectionMidAngle(tier, index);
  const sideline = Math.abs(Math.sin(theta)); // 1 on the long sides
  if (tier.id === 'lower') return 240 + Math.round(sideline * 4) * 30;
  return 112 + Math.round(sideline * 3) * 16;
}

export const COURTSIDE_PRICE = 1450;
