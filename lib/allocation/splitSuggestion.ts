/**
 * The degraded path: enough seats exist, but not side by side.
 *
 * Returning nothing here would be the worst possible answer — the user can see
 * free seats on the map and we would be telling them there are none. Instead we
 * greedily take the largest runs until the party is covered, and the UI labels
 * the result clearly as "not all together".
 *
 * Greedy is the right strategy here precisely because it is not the strategy
 * for the main path: once seats cannot be together, the only remaining goal is
 * to keep the party in as few pieces as possible, and largest-first does that.
 */
import type { Seat, SeatGroup, SeatRow } from '@/types';

interface Run {
  rowIndex: number;
  rowLabel: string;
  startIndex: number;
  seats: Seat[];
}

/** Every maximal run of consecutive available seats, aisles respected. */
export function allAvailableRuns(rows: SeatRow[]): Run[] {
  const runs: Run[] = [];

  for (const row of rows) {
    let current: Seat[] = [];
    let startIndex = 0;

    const flush = () => {
      if (current.length > 0) {
        runs.push({
          rowIndex: row.rowIndex,
          rowLabel: row.rowLabel,
          startIndex,
          seats: current,
        });
        current = [];
      }
    };

    for (let i = 0; i < row.seats.length; i++) {
      const seat = row.seats[i];
      if (seat.status === 'available') {
        if (current.length === 0) startIndex = i;
        current.push(seat);
      } else {
        flush();
      }
      if (seat.aisleAfter) flush();
    }
    flush();
  }

  return runs;
}

function toGroup(run: Run, seats: Seat[]): SeatGroup {
  return {
    rowLabel: run.rowLabel,
    rowIndex: run.rowIndex,
    startIndex: run.startIndex,
    seats,
    totalPaise: seats.reduce((sum, s) => sum + s.pricePaise, 0),
    score: 0,
    reasons: [
      seats.length === 1
        ? `1 seat in row ${run.rowLabel}`
        : seats.length === 2
          ? `2 together in row ${run.rowLabel}`
          : `${seats.length} together in row ${run.rowLabel}`,
    ],
  };
}

/**
 * Covers `k` seats using as few separate runs as possible.
 *
 * Returns an empty array when the hall genuinely cannot supply `k` seats —
 * callers should have rejected that case earlier, but this stays honest rather
 * than returning a partial party.
 */
export function buildSplitSuggestion(rows: SeatRow[], k: number): SeatGroup[] {
  const runs = allAvailableRuns(rows).sort((a, b) => {
    if (b.seats.length !== a.seats.length) return b.seats.length - a.seats.length;
    // Deterministic tie-break, same rule as the main path.
    if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
    return a.startIndex - b.startIndex;
  });

  const chosen: SeatGroup[] = [];
  let remaining = k;

  for (const run of runs) {
    if (remaining === 0) break;
    const take = Math.min(run.seats.length, remaining);
    chosen.push(toGroup(run, run.seats.slice(0, take)));
    remaining -= take;
  }

  return remaining > 0 ? [] : chosen;
}
