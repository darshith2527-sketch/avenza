/**
 * ALG-01 .. ALG-15 from section 14 of the blueprint.
 *
 * Row states are written as strings so the fixture reads like the seat map:
 *   '.'  available
 *   'X'  booked
 *   'B'  blocked
 *   'H'  held by another session
 *   '|'  an aisle follows the preceding seat
 */
import { describe, expect, it } from 'vitest';
import type { Seat, SeatCategory, SeatRow } from '@/types';
import { findAdjacentGroups } from '../findAdjacentGroups';
import { idealRowIndex } from '../scoreWindow';

const PRICE: Record<SeatCategory, number> = {
  standard: 25000,
  premium: 35000,
  recliner: 45000,
};

/**
 * Builds a row from a pattern string. `|` marks an aisle after the previous
 * seat and does not itself consume a seat position.
 */
function row(rowIndex: number, pattern: string, category: SeatCategory = 'standard'): SeatRow {
  const rowLabel = String.fromCharCode(65 + rowIndex);
  const seats: Seat[] = [];
  let position = 0;

  for (const ch of pattern.replace(/\s/g, '')) {
    if (ch === '|') {
      if (seats.length > 0) seats[seats.length - 1].aisleAfter = true;
      continue;
    }
    const status = ch === '.' ? 'available' : ch === 'X' ? 'booked' : ch === 'B' ? 'blocked' : 'held';
    seats.push({
      id: `${rowLabel}${position + 1}`,
      rowLabel,
      rowIndex,
      seatNumber: position + 1,
      positionIndex: position,
      category,
      pricePaise: PRICE[category],
      status,
      isAccessible: false,
      aisleAfter: false,
    });
    position++;
  }

  return { rowLabel, rowIndex, seats };
}

/** Renders a group as 'A1,A2,A3' for readable assertions. */
function ids(group: { seats: Seat[] }): string {
  return group.seats.map((s) => s.id).join(',');
}

describe('findAdjacentGroups', () => {
  it("ALG-01: the brief's own example — A1 A2 A3 free, A6 A7 A8 free, k=3", () => {
    // 'A1 A2 A3 A6 A7 A8 available' means positions 4 and 5 (A4, A5) are taken.
    const rows = [row(0, '. . . X X . . .')];
    const result = findAdjacentGroups(rows, 3);

    expect(result.status).toBe('OK');
    const found = result.groups.map(ids);
    expect(found).toContain('A1,A2,A3');
    // Both valid runs are offered, deduplicated to one per run.
    expect(found).toContain('A6,A7,A8');
    expect(result.groups).toHaveLength(2);
  });

  it('ALG-02: overlapping windows are deduplicated to one per run', () => {
    const rows = [row(0, '. . . X X . . .')];
    const result = findAdjacentGroups(rows, 2);

    // Run 1 (3 seats) yields 2 windows, run 2 (3 seats) yields 2 windows.
    // After deduplication: exactly one group per run.
    expect(result.status).toBe('OK');
    expect(result.groups).toHaveLength(2);
    const runLabels = result.groups.map((g) => g.startIndex);
    expect(new Set(runLabels).size).toBe(2);
  });

  it('ALG-03: in a fully free row the most central window wins, not the first', () => {
    const rows = [row(0, '. . . . . . . .')];
    const result = findAdjacentGroups(rows, 4);

    expect(result.status).toBe('OK');
    // 8 seats, k=4 — the centred window starts at position 2 (A3..A6).
    expect(ids(result.groups[0])).toBe('A3,A4,A5,A6');
    expect(ids(result.groups[0])).not.toBe('A1,A2,A3,A4');
  });

  it('ALG-04: a fully booked row yields no group from that row', () => {
    const rows = [row(0, 'X X X X X X X X'), row(1, '. . . . . . . .')];
    const result = findAdjacentGroups(rows, 2);

    expect(result.status).toBe('OK');
    expect(result.groups.every((g) => g.rowIndex === 1)).toBe(true);
  });

  it('ALG-05: a sold-out hall reports INSUFFICIENT_SEATS, not an empty success', () => {
    const rows = [row(0, 'X X X X'), row(1, 'X X X X')];
    const result = findAdjacentGroups(rows, 1);

    expect(result.status).toBe('INSUFFICIENT_SEATS');
    expect(result.groups).toHaveLength(0);
    expect(result.message).toMatch(/sold out/i);
  });

  it('ALG-06: scattered seats fall back to a labelled split suggestion', () => {
    const rows = [row(0, '. . X . . X . .')];
    const result = findAdjacentGroups(rows, 3);

    expect(result.status).toBe('NO_ADJACENT_GROUP');
    expect(result.groups).toHaveLength(0);
    // Covers 3 seats across the fewest runs: 2 from one run, 1 from another.
    const covered = result.fallback.reduce((n, g) => n + g.seats.length, 0);
    expect(covered).toBe(3);
    expect(result.fallback.length).toBeGreaterThan(1);
    expect(result.message).toMatch(/side by side/i);
  });

  it('ALG-07: an aisle breaks a run even between consecutive seat numbers', () => {
    // 8 free seats but an aisle after position 3 (A4).
    const rows = [row(0, '. . . . | . . . .')];
    const result = findAdjacentGroups(rows, 4);

    expect(result.status).toBe('OK');
    // Valid: A1-A4 and A5-A8. Invalid: anything spanning the aisle, e.g. A2-A5.
    for (const group of result.groups) {
      const numbers = group.seats.map((s) => s.seatNumber);
      const spansAisle = numbers.includes(4) && numbers.includes(5);
      expect(spansAisle).toBe(false);
    }
    const found = result.groups.map(ids);
    expect(found).toContain('A1,A2,A3,A4');
    expect(found).toContain('A5,A6,A7,A8');
  });

  it('ALG-08: a category match outranks a better-positioned mixed window', () => {
    // Row 0 is the ideal row and fully premium; row 1 is also free but standard.
    const rows = [
      row(0, '. . . . . . . .', 'premium'),
      row(1, '. . . . . . . .', 'standard'),
    ];
    const withPref = findAdjacentGroups(rows, 3, { preferCategory: 'premium' });

    expect(withPref.status).toBe('OK');
    expect(withPref.groups[0].seats.every((s) => s.category === 'premium')).toBe(true);
  });

  it('ALG-09: the row-preference term picks the ideal row over the front row', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i, '. . . . . . . .'));
    const result = findAdjacentGroups(rows, 4);
    const ideal = idealRowIndex(rows.length);

    expect(result.status).toBe('OK');
    expect(result.groups[0].rowIndex).toBe(ideal);
    expect(result.groups[0].rowIndex).not.toBe(0);
  });

  it('ALG-10: ordering is deterministic across repeated runs', () => {
    const build = () => [row(0, '. . . . . .'), row(1, '. . . . . .'), row(2, '. . . . . .')];
    const a = findAdjacentGroups(build(), 2);
    const b = findAdjacentGroups(build(), 2);

    expect(a.groups.map(ids)).toEqual(b.groups.map(ids));
    expect(a.groups.map((g) => g.score)).toEqual(b.groups.map((g) => g.score));
  });

  it('ALG-11: a blocked seat breaks a run exactly like a booked one', () => {
    const booked = findAdjacentGroups([row(0, '. . X . . . .')], 3);
    const blocked = findAdjacentGroups([row(0, '. . B . . . .')], 3);

    expect(blocked.status).toBe(booked.status);
    expect(blocked.groups.map(ids)).toEqual(booked.groups.map(ids));
  });

  it('ALG-12: a held seat breaks a run exactly like a booked one', () => {
    const booked = findAdjacentGroups([row(0, '. . X . . . .')], 3);
    const held = findAdjacentGroups([row(0, '. . H . . . .')], 3);

    expect(held.status).toBe(booked.status);
    expect(held.groups.map(ids)).toEqual(booked.groups.map(ids));
  });

  it('ALG-13: k=1 returns the single best-scored seat', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i, '. . . . . . . .'));
    const result = findAdjacentGroups(rows, 1);

    expect(result.status).toBe('OK');
    expect(result.groups[0].seats).toHaveLength(1);
    expect(result.groups[0].rowIndex).toBe(idealRowIndex(rows.length));
  });

  it('ALG-14: a request larger than the hall is rejected before any scan', () => {
    const rows = [row(0, '. . . .')];
    const result = findAdjacentGroups(rows, 201);

    expect(result.status).toBe('INSUFFICIENT_SEATS');
    expect(result.message).toContain('4 seats');
  });

  it('ALG-15: exactly k seats free in exactly one place returns exactly that place', () => {
    const rows = [row(0, 'X X . . . X X X')];
    const result = findAdjacentGroups(rows, 3);

    expect(result.status).toBe('OK');
    expect(result.groups).toHaveLength(1);
    expect(ids(result.groups[0])).toBe('A3,A4,A5');
  });

  it('ALG-08b: when no group matches the requested category, fall back and say so', () => {
    const rows = [
      row(0, 'X X X X X X X X', 'premium'),
      row(1, '. . . . . . . .', 'standard'),
    ];
    const result = findAdjacentGroups(rows, 3, { preferCategory: 'premium' });

    expect(result.status).toBe('OK');
    expect(result.groups.length).toBeGreaterThan(0);
    expect(result.groups[0].seats.every((s) => s.category === 'standard')).toBe(true);
    expect(result.message).toMatch(/no premium seats are available together/i);
  });

  it('ALG-16: every group carries reasons, always opening with the togetherness clause', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i, '. . . . | . . . . . . . . | . . . .'));
    const result = findAdjacentGroups(rows, 4);

    expect(result.groups.length).toBeGreaterThan(0);
    for (const group of result.groups) {
      expect(group.reasons.length).toBeGreaterThanOrEqual(2);
      expect(group.reasons[0]).toBe(`all 4 together in row ${group.rowLabel}`);
      // The score is internal — it must never leak into user-facing text.
      expect(group.reasons.join(' ')).not.toMatch(/score|\d+\.\d/);
    }
  });

  it('ALG-17: no two suggestions in one result share an identical explanation', () => {
    // A deliberately repetitive hall: every row identical, so the naive
    // explanation ("good view, centred") would repeat across suggestions.
    const fixtures = [
      Array.from({ length: 10 }, (_, i) => row(i, '. . . . . . . . . . . .')),
      Array.from({ length: 10 }, (_, i) => row(i, '. . . X X . . . X X . . .')),
      [row(0, '. . . X . . . X . . .'), row(1, '. . . X . . . X . . .')],
    ];

    for (const rows of fixtures) {
      const result = findAdjacentGroups(rows, 3);
      const lists = result.groups.map((g) => g.reasons.join('|'));
      expect(new Set(lists).size).toBe(lists.length);
    }
  });

  it('ALG-16b: the explanation agrees with the ranking', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i, '. . . . . . . . . . . .'));
    const result = findAdjacentGroups(rows, 4);

    // The top group is in the ideal row, so it must say so — and the
    // runner-up, one row away, must not claim the best view.
    expect(result.groups[0].reasons).toContain('in the best-view row');
    expect(result.groups[1].reasons).not.toContain('in the best-view row');
    expect(result.message).toContain(result.groups[0].reasons[0]);
  });

  it('ALG-06b: split fallback groups explain themselves too', () => {
    const rows = [row(0, '. . X . . X . .')];
    const result = findAdjacentGroups(rows, 3);

    expect(result.status).toBe('NO_ADJACENT_GROUP');
    for (const g of result.fallback) {
      expect(g.reasons[0]).toMatch(/in row A$/);
    }
  });

  it('ALG-18: suggestions spread across rows instead of three variants of one row', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      row(i, '. . . . . | . . . . . . . . . . | . . . . .'),
    );
    const result = findAdjacentGroups(rows, 4);
    const rowsUsed = new Set(result.groups.map((g) => g.rowIndex));

    expect(result.groups).toHaveLength(3);
    expect(rowsUsed.size).toBe(3);
    // Still ranked: scores never go down the list in the wrong direction.
    const scores = result.groups.map((g) => g.score);
    expect([...scores].sort((a, b) => a - b)).toEqual(scores);
  });

  it('ALG-18b: the aisle bonus breaks ties but never pulls a group off-centre', () => {
    // 20 seats, aisle after position 14. A centred block and an aisle-touching
    // block are both available in the same run.
    const rows = [row(0, '. . . . . . . . . . . . . . . | . . . . .')];
    const result = findAdjacentGroups(rows, 4);

    const first = result.groups[0];
    expect(first.reasons).toContain('centred in the row');
    // Centred 4 in a 20-seat row = positions 8..11 = seats 9..12.
    expect(first.seats.map((s) => s.seatNumber)).toEqual([9, 10, 11, 12]);
  });

  it('wording: two seats read naturally', () => {
    const result = findAdjacentGroups([row(0, '. . . .')], 2);
    expect(result.groups[0].reasons[0]).toBe('both together in row A');
  });

  it('bonus: capacity and availability produce distinct messages', () => {
    const tooBigForHall = findAdjacentGroups([row(0, '. . . .')], 10);
    const tooBigForShow = findAdjacentGroups([row(0, '. . X X')], 3);

    expect(tooBigForHall.message).toMatch(/hall has/i);
    expect(tooBigForShow.message).toMatch(/left for this show/i);
    expect(tooBigForHall.message).not.toBe(tooBigForShow.message);
  });
});
