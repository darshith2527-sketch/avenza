import { describe, expect, it } from 'vitest';
import type { Seat, SeatRow, SeatStatus } from '@/types';
import { initialPosition, nextPosition } from '../navigation';
import { seatLabel } from '../seatLabel';

/** '.' available, 'X' booked, 'B' blocked, 'H' held. */
function grid(...patterns: string[]): SeatRow[] {
  return patterns.map((p, r) => {
    const rowLabel = String.fromCharCode(65 + r);
    const seats = [...p.replace(/\s/g, '')].map((ch, c): Seat => ({
      id: `${rowLabel}${c + 1}`,
      rowLabel,
      rowIndex: r,
      seatNumber: c + 1,
      positionIndex: c,
      category: 'premium',
      pricePaise: 35000,
      status: ({ '.': 'available', X: 'booked', B: 'blocked', H: 'held' } as Record<string, SeatStatus>)[ch],
      isAccessible: false,
      aisleAfter: false,
    }));
    return { rowLabel, rowIndex: r, seats };
  });
}

describe('nextPosition', () => {
  it('Left/Right step along the row and stop at the edges', () => {
    const rows = grid('. . . .');
    expect(nextPosition(rows, { row: 0, col: 1 }, 'ArrowRight')).toEqual({ row: 0, col: 2 });
    expect(nextPosition(rows, { row: 0, col: 3 }, 'ArrowRight')).toEqual({ row: 0, col: 3 });
    expect(nextPosition(rows, { row: 0, col: 0 }, 'ArrowLeft')).toEqual({ row: 0, col: 0 });
  });

  it('TC-19: arrow keys skip blocked seats', () => {
    const rows = grid('. B B .');
    expect(nextPosition(rows, { row: 0, col: 0 }, 'ArrowRight')).toEqual({ row: 0, col: 3 });
    expect(nextPosition(rows, { row: 0, col: 3 }, 'ArrowLeft')).toEqual({ row: 0, col: 0 });
  });

  it('booked and held seats stay focusable so users can learn why', () => {
    const rows = grid('. X H .');
    expect(nextPosition(rows, { row: 0, col: 0 }, 'ArrowRight')).toEqual({ row: 0, col: 1 });
    expect(nextPosition(rows, { row: 0, col: 1 }, 'ArrowRight')).toEqual({ row: 0, col: 2 });
  });

  it('Up/Down keep the column, or land on the nearest valid seat if it is blocked', () => {
    const rows = grid('. . . .', '. B . .');
    expect(nextPosition(rows, { row: 0, col: 2 }, 'ArrowDown')).toEqual({ row: 1, col: 2 });
    const landed = nextPosition(rows, { row: 0, col: 1 }, 'ArrowDown');
    expect(landed.row).toBe(1);
    expect([0, 2]).toContain(landed.col);
  });

  it('Up/Down skip a fully blocked row', () => {
    const rows = grid('. . .', 'B B B', '. . .');
    expect(nextPosition(rows, { row: 0, col: 1 }, 'ArrowDown')).toEqual({ row: 2, col: 1 });
  });

  it('Home/End go to the row ends; with Ctrl, to the ends of the hall', () => {
    const rows = grid('B . . .', '. . . B');
    expect(nextPosition(rows, { row: 0, col: 2 }, 'Home')).toEqual({ row: 0, col: 1 });
    expect(nextPosition(rows, { row: 1, col: 0 }, 'End')).toEqual({ row: 1, col: 2 });
    expect(nextPosition(rows, { row: 1, col: 1 }, 'Home', true)).toEqual({ row: 0, col: 1 });
    expect(nextPosition(rows, { row: 0, col: 1 }, 'End', true)).toEqual({ row: 1, col: 2 });
  });

  it('initial focus prefers a selected seat, then the first available one', () => {
    const rows = grid('B X . .', '. . . .');
    expect(initialPosition(rows, new Set())).toEqual({ row: 0, col: 2 });
    expect(initialPosition(rows, new Set(['B3']))).toEqual({ row: 1, col: 2 });
  });
});

describe('seatLabel (TC-20)', () => {
  const [row] = grid('. X B H');
  it('leads with identity, ends with state', () => {
    expect(seatLabel(row.seats[0], { selected: false })).toBe('Row A seat 1, Premium, 350 rupees, available');
    expect(seatLabel(row.seats[0], { selected: true })).toMatch(/, selected$/);
    expect(seatLabel(row.seats[1], { selected: false })).toMatch(/^Row A seat 2,.*already booked$/);
    expect(seatLabel(row.seats[2], { selected: false })).toBe('Row A seat 3, unavailable');
    expect(seatLabel(row.seats[3], { selected: false })).toMatch(/temporarily unavailable$/);
  });

  it('names recommendation membership and accessibility', () => {
    const seat = { ...row.seats[0], isAccessible: true };
    expect(seatLabel(seat, { selected: false, recommendedIn: 2 })).toBe(
      'Row A seat 1, Premium, 350 rupees, wheelchair accessible, available, recommended as part of option 2',
    );
  });
});
