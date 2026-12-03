/**
 * The accessible name for a seat.
 *
 * Identity first, state last: screen-reader users moving quickly hear the start
 * of each label and interrupt, so "Row F seat 8" must come before anything
 * else. State goes at the end so it is the last thing heard before moving on.
 */
import type { Seat, SeatCategory } from '@/types';

const CATEGORY: Record<SeatCategory, string> = {
  standard: 'Standard',
  premium: 'Premium',
  recliner: 'Recliner',
};

export interface SeatLabelContext {
  selected: boolean;
  /** 1-based recommendation number when this seat is part of a suggestion. */
  recommendedIn?: number;
}

export function rupeesInWords(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `${rupees} rupee${rupees === 1 ? '' : 's'}`;
}

export function seatStateWords(seat: Seat, ctx: SeatLabelContext): string {
  if (seat.status === 'blocked') return 'unavailable';
  if (seat.status === 'booked') return 'already booked';
  if (seat.status === 'held') return 'temporarily unavailable';
  if (ctx.selected) return 'selected';
  if (ctx.recommendedIn) return `available, recommended as part of option ${ctx.recommendedIn}`;
  return 'available';
}

export function seatLabel(seat: Seat, ctx: SeatLabelContext): string {
  const parts = [`Row ${seat.rowLabel} seat ${seat.seatNumber}`];
  if (seat.status !== 'blocked') {
    parts.push(CATEGORY[seat.category], rupeesInWords(seat.pricePaise));
  }
  if (seat.isAccessible) parts.push('wheelchair accessible');
  parts.push(seatStateWords(seat, ctx));
  return parts.join(', ');
}
