/**
 * Keyboard movement around the seat grid, as a pure function.
 *
 * Kept out of the component so every rule — skip blocked seats, jump aisles,
 * land on the nearest valid seat when moving between rows — is unit-testable
 * without a browser.
 *
 * Rules:
 *   - Blocked seats are never focusable. Arrow keys pass over them.
 *   - Booked and held seats ARE focusable: a user needs to be able to inspect
 *     them to learn why a row is unavailable.
 *   - Aisles are visual gaps only; Left/Right cross them like any other step.
 *   - Movement stops at the edges rather than wrapping. Wrapping from K20 back
 *     to A1 disorients more than it helps in a spatial layout.
 */
import type { Seat, SeatRow } from '@/types';

export interface GridPosition {
  row: number; // index into rows[]
  col: number; // index into rows[row].seats[]
}

export type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export function isFocusable(seat: Seat | undefined): boolean {
  return seat !== undefined && seat.status !== 'blocked';
}

function firstFocusableIn(row: SeatRow): number {
  return row.seats.findIndex(isFocusable);
}

function lastFocusableIn(row: SeatRow): number {
  for (let i = row.seats.length - 1; i >= 0; i--) if (isFocusable(row.seats[i])) return i;
  return -1;
}

/** Nearest focusable seat to `col` in `row`, searching outward; -1 if none. */
function nearestFocusable(row: SeatRow, col: number): number {
  for (let d = 0; d < row.seats.length; d++) {
    if (isFocusable(row.seats[col - d])) return col - d;
    if (isFocusable(row.seats[col + d])) return col + d;
  }
  return -1;
}

/** Where focus starts: the first selected seat, else the first available, else any focusable. */
export function initialPosition(rows: SeatRow[], selected: ReadonlySet<string>): GridPosition | null {
  const order: Array<(s: Seat) => boolean> = [
    (s) => selected.has(s.id),
    (s) => s.status === 'available',
    isFocusable,
  ];
  for (const test of order) {
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].seats.findIndex(test);
      if (c !== -1) return { row: r, col: c };
    }
  }
  return null;
}

/**
 * The next position for a key press, or the same position when the move would
 * leave the grid. `ctrl` turns Home/End into first-seat-of-hall / last-seat-of-hall.
 */
export function nextPosition(rows: SeatRow[], from: GridPosition, key: NavKey, ctrl = false): GridPosition {
  const row = rows[from.row];

  switch (key) {
    case 'ArrowLeft': {
      for (let c = from.col - 1; c >= 0; c--) if (isFocusable(row.seats[c])) return { row: from.row, col: c };
      return from;
    }
    case 'ArrowRight': {
      for (let c = from.col + 1; c < row.seats.length; c++) {
        if (isFocusable(row.seats[c])) return { row: from.row, col: c };
      }
      return from;
    }
    case 'ArrowUp':
    case 'ArrowDown': {
      const step = key === 'ArrowUp' ? -1 : 1;
      // Skip any row with no focusable seat at all (a fully blocked row).
      for (let r = from.row + step; r >= 0 && r < rows.length; r += step) {
        const c = nearestFocusable(rows[r], Math.min(from.col, rows[r].seats.length - 1));
        if (c !== -1) return { row: r, col: c };
      }
      return from;
    }
    case 'Home': {
      if (ctrl) return initialFocusable(rows, 'first') ?? from;
      const c = firstFocusableIn(row);
      return c === -1 ? from : { row: from.row, col: c };
    }
    case 'End': {
      if (ctrl) return initialFocusable(rows, 'last') ?? from;
      const c = lastFocusableIn(row);
      return c === -1 ? from : { row: from.row, col: c };
    }
  }
}

function initialFocusable(rows: SeatRow[], which: 'first' | 'last'): GridPosition | null {
  if (which === 'first') {
    for (let r = 0; r < rows.length; r++) {
      const c = firstFocusableIn(rows[r]);
      if (c !== -1) return { row: r, col: c };
    }
  } else {
    for (let r = rows.length - 1; r >= 0; r--) {
      const c = lastFocusableIn(rows[r]);
      if (c !== -1) return { row: r, col: c };
    }
  }
  return null;
}
