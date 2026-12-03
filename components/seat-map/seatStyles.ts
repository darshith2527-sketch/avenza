/**
 * Seat appearance, shared by the map and the legend so the legend can never
 * drift from what the map actually draws.
 *
 * Every state differs on THREE channels — fill, border style, and glyph — so a
 * user who cannot distinguish the colours still can tell the states apart. The
 * glyph alone is sufficient, which is the test: view the map in greyscale.
 */
import type { SeatCategory } from '@/types';

export type VisualState = 'available' | 'selected' | 'recommended' | 'booked' | 'held' | 'blocked';

export const STATE_CLASSES: Record<VisualState, string> = {
  available: 'bg-slate-100 border border-solid border-slate-500 text-slate-800 hover:bg-slate-200',
  selected: 'bg-teal-700 border-2 border-solid border-teal-950 text-white',
  recommended: 'bg-amber-50 border-2 border-dashed border-amber-700 text-slate-900 hover:bg-amber-100',
  // Solid, NOT opacity-faded: opacity is the most common way a palette that
  // passes contrast on paper fails once composited in the browser.
  booked: 'bg-slate-500 border border-solid border-slate-500 text-white cursor-not-allowed',
  held: 'bg-slate-100 border border-dotted border-slate-500 text-slate-700 cursor-not-allowed',
  blocked: 'border border-transparent text-slate-500',
};

/** The glyph shown instead of (or over) the seat number. null = show the number. */
export const STATE_GLYPH: Record<VisualState, string | null> = {
  available: null,
  selected: '✓',
  recommended: null,
  booked: '✕',
  held: '⋯',
  blocked: '—',
};

export const STATE_NAME: Record<VisualState, string> = {
  available: 'Available',
  selected: 'Selected',
  recommended: 'Recommended',
  booked: 'Booked',
  held: 'On hold',
  blocked: 'Unavailable',
};

/** Category is carried by a bar along the top edge — fill is already spoken for by state. */
export const CATEGORY_BAR: Record<SeatCategory, string> = {
  standard: 'bg-blue-600',
  premium: 'bg-violet-600',
  recliner: 'bg-orange-700',
};

export const CATEGORY_NAME: Record<SeatCategory, string> = {
  standard: 'Standard',
  premium: 'Premium',
  recliner: 'Recliner',
};
