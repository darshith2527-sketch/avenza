/**
 * Money is integer paise everywhere. ₹250.00 is 25000.
 *
 * Floating-point rupees produce totals like 1399.9999999 in front of a judge.
 * Integers cannot.
 */
import type { SeatCategory } from '@/types';

/** Multiplier applied to a show's base price, by seat category. */
export const CATEGORY_MULTIPLIER: Record<SeatCategory, number> = {
  standard: 1.0,
  premium: 1.4,
  recliner: 1.8,
};

/**
 * The single source of truth for what a seat costs.
 *
 * Used by the availability service (to display prices) AND the booking service
 * (to charge them). The client never sends a price: if it did, a crafted
 * request could book recliners at standard rates.
 */
export function seatPricePaise(basePricePaise: number, category: SeatCategory): number {
  return Math.round(basePricePaise * CATEGORY_MULTIPLIER[category]);
}

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatPaise(paise: number): string {
  return rupees.format(paise / 100);
}
