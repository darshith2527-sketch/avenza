'use client';

/**
 * One seat. A dumb, memoised button: it renders state and reports events, and
 * owns no logic. Focus management lives in SeatMap.
 *
 * Structure: a gridcell CONTAINING a real <button>, not a <button role="gridcell">.
 * Overriding the button's role would strip its toggle-button semantics, so
 * aria-pressed would stop being valid and "selected" would stop being read out.
 */
import { forwardRef, memo } from 'react';
import type { Seat as SeatData } from '@/types';
import { seatLabel } from './seatLabel';
import { CATEGORY_BAR, STATE_CLASSES, STATE_GLYPH, type VisualState } from './seatStyles';

export interface SeatProps {
  seat: SeatData;
  selected: boolean;
  recommendedIn?: number;
  /** True for exactly one seat in the grid: the roving tab stop. */
  tabbable: boolean;
  onActivate: (seat: SeatData) => void;
  onFocusSeat: (seat: SeatData) => void;
}

export function visualStateOf(seat: SeatData, selected: boolean, recommended: boolean): VisualState {
  if (seat.status !== 'available') return seat.status;
  if (selected) return 'selected';
  if (recommended) return 'recommended';
  return 'available';
}

const SeatButton = forwardRef<HTMLButtonElement, SeatProps>(function Seat(
  { seat, selected, recommendedIn, tabbable, onActivate, onFocusSeat },
  ref,
) {
  const state = visualStateOf(seat, selected, recommendedIn !== undefined);
  const label = seatLabel(seat, { selected, recommendedIn });
  const glyph = STATE_GLYPH[state];
  const size = 'h-11 w-11 lg:h-8 lg:w-8'; // 44px touch target below lg; 32px with a pointer, so the whole hall fits

  if (state === 'blocked') {
    // Not a button: nothing can be done with it, and arrow keys skip it.
    return (
      <span className={`relative flex ${size} items-center justify-center text-sm ${STATE_CLASSES.blocked}`}>
        <span aria-hidden="true">{glyph}</span>
        <span className="sr-only">{label}</span>
      </span>
    );
  }

  const interactive = seat.status === 'available';

  return (
    <button
      ref={ref}
      type="button"
      data-seat-id={seat.id}
      data-state={state}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      aria-pressed={interactive ? selected : undefined}
      // aria-disabled, not `disabled`: a disabled button cannot be focused, and
      // a keyboard user needs to reach a booked seat to hear why it's booked.
      aria-disabled={interactive ? undefined : true}
      onClick={() => onActivate(seat)}
      onFocus={() => onFocusSeat(seat)}
      className={`relative flex ${size} touch-manipulation select-none items-center justify-center overflow-hidden rounded-t-lg rounded-b-sm text-xs font-medium transition-colors ${STATE_CLASSES[state]}`}
    >
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${CATEGORY_BAR[seat.category]}`} />
      <span aria-hidden="true" className={glyph ? 'text-base leading-none' : ''}>
        {glyph ?? seat.seatNumber}
      </span>
      {seat.isAccessible && (
        <span aria-hidden="true" className="absolute bottom-0 right-0.5 text-[9px] leading-none">
          ♿
        </span>
      )}
    </button>
  );
});

export default memo(SeatButton);
