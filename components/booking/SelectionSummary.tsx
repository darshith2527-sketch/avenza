'use client';

/**
 * What the user has chosen. Phase 7 version: seats, total, remove, clear.
 * Phase 8 adds the booking form below it.
 *
 * Says "selected", never "reserved": nothing here has touched the server.
 */
import type { Seat } from '@/types';
import { formatPaise } from '@/lib/utils/money';

export interface SelectionSummaryProps {
  seats: Seat[];
  onRemove: (seat: Seat) => void;
  onClear: () => void;
  children?: React.ReactNode;
}

export default function SelectionSummary({ seats, onRemove, onClear, children }: SelectionSummaryProps) {
  const total = seats.reduce((sum, s) => sum + s.pricePaise, 0);

  return (
    <section aria-labelledby="summary-heading" className="rounded-lg border border-slate-300 p-4">
      <h2 id="summary-heading" className="text-base font-semibold">
        Your seats
      </h2>
      {seats.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">No seats selected yet. Pick seats on the map, or find seats for your group.</p>
      ) : (
        <>
          <ul aria-label="Selected seats" className="mt-3 flex flex-wrap gap-2">
            {seats.map((seat) => (
              <li key={seat.id}>
                <button
                  type="button"
                  onClick={() => onRemove(seat)}
                  aria-label={`Remove row ${seat.rowLabel} seat ${seat.seatNumber}`}
                  className="flex min-h-11 items-center gap-1.5 rounded-full border border-teal-800 bg-teal-50 px-3 text-sm font-medium text-teal-950 hover:bg-teal-100 lg:min-h-8"
                >
                  {seat.rowLabel}
                  {seat.seatNumber}
                  <span aria-hidden="true">✕</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-baseline justify-between">
            <span className="text-sm text-slate-700">
              {seats.length} seat{seats.length === 1 ? '' : 's'}
            </span>
            <span className="text-lg font-semibold">{formatPaise(total)}</span>
          </p>
          <button
            type="button"
            onClick={onClear}
            className="mt-2 min-h-11 text-sm text-slate-700 underline underline-offset-4 hover:text-slate-950 lg:min-h-0"
          >
            Clear selection
          </button>
        </>
      )}
      {children}
    </section>
  );
}
