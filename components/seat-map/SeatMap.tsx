'use client';

/**
 * The seat grid. Owns keyboard focus; renders everything else from props.
 *
 * The whole grid is ONE tab stop (roving tabindex). Exactly one seat has
 * tabIndex=0; arrow keys move it. Tab leaves the grid. In a 200-seat hall the
 * alternative — every seat tabbable — means 200 key presses to get past the
 * map: technically accessible, practically unusable.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Seat as SeatData, SeatRow } from '@/types';
import Seat from './Seat';
import { initialPosition, nextPosition, type GridPosition, type NavKey } from './navigation';

export interface SeatMapProps {
  rows: SeatRow[];
  selected: ReadonlySet<string>;
  /** seatId → 1-based recommendation number. */
  recommended?: ReadonlyMap<string, number>;
  onToggle: (seat: SeatData) => void;
  /** Called when the user activates a seat that can't be chosen. */
  onUnavailable: (seat: SeatData) => void;
  onClear: () => void;
  describedBy?: string;
}

const NAV_KEYS = new Set<string>(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export default function SeatMap({
  rows,
  selected,
  recommended,
  onToggle,
  onUnavailable,
  onClear,
  describedBy,
}: SeatMapProps) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [position, setPosition] = useState<GridPosition | null>(() => initialPosition(rows, selected));

  // Positions are by index; if the rows are replaced (a refresh after a
  // conflict), keep the position if it is still a focusable seat.
  useEffect(() => {
    setPosition((p) => {
      const seat = p ? rows[p.row]?.seats[p.col] : undefined;
      return seat && seat.status !== 'blocked' ? p : initialPosition(rows, selected);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const index = useMemo(() => {
    const m = new Map<string, GridPosition>();
    rows.forEach((row, r) => row.seats.forEach((seat, c) => m.set(seat.id, { row: r, col: c })));
    return m;
  }, [rows]);

  const focusAt = useCallback(
    (p: GridPosition) => {
      setPosition(p);
      const seat = rows[p.row]?.seats[p.col];
      const el = seat ? buttons.current.get(seat.id) : undefined;
      if (el) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    },
    [rows],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Where the user IS is whichever seat has focus — read it from the DOM, not
    // from state. State can lag: a seat focused before hydration finishes never
    // fires React's onFocus, and the next arrow key would move from a stale
    // position. Found by the Playwright suite.
    const focusedId = (e.target as HTMLElement).closest('[data-seat-id]')?.getAttribute('data-seat-id');
    const from = (focusedId && index.get(focusedId)) || position;
    if (!from) return;
    if (e.key === 'Escape') {
      if (selected.size > 0) {
        e.preventDefault();
        onClear();
      }
      return;
    }
    if (!NAV_KEYS.has(e.key)) return;
    // Stop the page scrolling out from under the user.
    e.preventDefault();
    focusAt(nextPosition(rows, from, e.key as NavKey, e.ctrlKey || e.metaKey));
  };

  const onActivate = useCallback(
    (seat: SeatData) => (seat.status === 'available' ? onToggle(seat) : onUnavailable(seat)),
    [onToggle, onUnavailable],
  );

  // Keep the roving stop in sync when a seat is focused by mouse or touch.
  const onFocusSeat = useCallback((seat: SeatData) => {
    const p = index.get(seat.id);
    if (p) setPosition((cur) => (cur && cur.row === p.row && cur.col === p.col ? cur : p));
  }, [index]);

  const seatsPerRow = rows[0]?.seats.length ?? 0;

  return (
    <div
      role="grid"
      aria-label={`Seat map, ${rows.length} rows, ${seatsPerRow} seats per row`}
      aria-describedby={describedBy}
      onKeyDown={onKeyDown}
      className="inline-flex min-w-full flex-col gap-1.5"
    >
      {rows.map((row, r) => (
        <div role="row" key={row.rowLabel} aria-rowindex={r + 1} className="flex items-center gap-1">
          <span
            role="rowheader"
            aria-colindex={1}
            className="sticky left-0 z-10 flex h-11 w-8 shrink-0 items-center justify-center bg-white text-sm font-semibold text-slate-700 lg:h-8"
          >
            {row.rowLabel}
          </span>
          {row.seats.map((seat, c) => (
            <div
              role="gridcell"
              key={seat.id}
              aria-colindex={c + 2}
              // Aisles are a visual gap only. They are not cells, so column
              // indices still match seat positions.
              className={seat.aisleAfter ? 'mr-5 lg:mr-6' : undefined}
            >
              <Seat
                ref={(el) => {
                  if (el) buttons.current.set(seat.id, el);
                  else buttons.current.delete(seat.id);
                }}
                seat={seat}
                selected={selected.has(seat.id)}
                recommendedIn={recommended?.get(seat.id)}
                tabbable={position !== null && position.row === r && position.col === c}
                onActivate={onActivate}
                onFocusSeat={onFocusSeat}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
