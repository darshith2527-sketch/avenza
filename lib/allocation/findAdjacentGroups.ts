/**
 * The seat allocation algorithm.
 *
 * Two stages, deliberately separated:
 *
 *   1. A fixed-width sliding window finds every run of `k` adjacent available
 *      seats. One pass per row, O(n) total, no judgement calls.
 *   2. A scoring function ranks the candidates. Every taste decision lives
 *      there, isolated and testable.
 *
 * Mixing the two produces an algorithm you can neither explain nor test. This
 * module imports nothing — no database, no React — which is what makes it
 * cheap to test exhaustively.
 */
import type { Seat, SeatGroup, SeatRow, SuggestionResult } from '@/types';
import { scoreWindow, type ScoringPrefs } from './scoreWindow';
import { buildSplitSuggestion } from './splitSuggestion';
import { announce, explainGroups } from './explain';

export const MAX_SEATS_PER_BOOKING = 8;
export const MAX_SUGGESTIONS = 3;

/** A window of k adjacent seats, before scoring. */
interface Candidate {
  rowIndex: number;
  rowLabel: string;
  startIndex: number;
  seats: Seat[];
  /** Identifies the underlying run of free seats, for deduplication. */
  runId: string;
}

export interface FindOptions extends ScoringPrefs {
  /** Max groups to return. Defaults to 3. */
  limit?: number;
}

/**
 * True when a seat can be part of a group. `booked`, `held` and `blocked` are
 * all equally impassable — which is exactly why status is computed before the
 * scan rather than during it.
 */
function isUsable(seat: Seat): boolean {
  return seat.status === 'available';
}

/**
 * Emits every window of exactly `k` seats from a run of consecutive available
 * seats. We do not widen beyond k: a run of 6 with k=3 yields four overlapping
 * candidates, and the scorer picks the best-positioned one.
 */
function emitWindowsFromRun(
  row: SeatRow,
  run: Seat[],
  startIndex: number,
  k: number,
  out: Candidate[],
): void {
  if (run.length < k) return;
  for (let offset = 0; offset <= run.length - k; offset++) {
    out.push({
      rowIndex: row.rowIndex,
      rowLabel: row.rowLabel,
      startIndex: startIndex + offset,
      seats: run.slice(offset, offset + k),
      runId: `${row.rowIndex}:${startIndex}`,
    });
  }
}

/**
 * Walks one row left to right, accumulating consecutive available seats.
 *
 * A run is terminated by an unavailable seat OR by an aisle. The aisle case is
 * the one most often missed: seat numbers either side of a walkway are
 * consecutive, but the seats are not adjacent in any sense a group of friends
 * cares about.
 */
function collectCandidatesForRow(row: SeatRow, k: number, out: Candidate[]): void {
  let run: Seat[] = [];
  let runStart = 0;

  for (let i = 0; i < row.seats.length; i++) {
    const seat = row.seats[i];

    if (isUsable(seat)) {
      if (run.length === 0) runStart = i;
      run.push(seat);
    } else {
      emitWindowsFromRun(row, run, runStart, k, out);
      run = [];
    }

    // An aisle after this seat ends the run regardless of what follows.
    if (seat.aisleAfter && run.length > 0) {
      emitWindowsFromRun(row, run, runStart, k, out);
      run = [];
    }
  }

  emitWindowsFromRun(row, run, runStart, k, out);
}

/**
 * Keeps only the best-scoring candidate per underlying run of free seats.
 *
 * Without this, a long empty row returns three shifts of the same block and the
 * user sees one option presented three times. Candidates must already be sorted
 * best-first.
 */
function dedupeByRun(sorted: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  const kept: Candidate[] = [];
  for (const candidate of sorted) {
    if (seen.has(candidate.runId)) continue;
    seen.add(candidate.runId);
    kept.push(candidate);
  }
  return kept;
}

/**
 * Spreads suggestions across rows.
 *
 * The row term costs 100 per row, a side position about 6, so pure score order
 * fills all three slots from the best row: three variations of one choice. The
 * user is better served by the best block in each of the best rows. We take
 * one per row in score order, then — only if fewer rows than slots have any
 * room — fill from the remaining runs.
 */
function diversifyRows(sorted: Candidate[], limit: number): Candidate[] {
  const picked: Candidate[] = [];
  const skipped: Candidate[] = [];
  const rowsUsed = new Set<number>();

  for (const candidate of sorted) {
    if (picked.length === limit) break;
    if (rowsUsed.has(candidate.rowIndex)) {
      skipped.push(candidate);
      continue;
    }
    rowsUsed.add(candidate.rowIndex);
    picked.push(candidate);
  }

  for (const candidate of skipped) {
    if (picked.length === limit) break;
    picked.push(candidate);
  }

  return picked;
}

function toGroup(candidate: Candidate, score: number): SeatGroup {
  return {
    rowLabel: candidate.rowLabel,
    rowIndex: candidate.rowIndex,
    startIndex: candidate.startIndex,
    seats: candidate.seats,
    totalPaise: candidate.seats.reduce((sum, s) => sum + s.pricePaise, 0),
    score,
    reasons: [],
  };
}

export function countAvailable(rows: SeatRow[]): number {
  let n = 0;
  for (const row of rows) for (const seat of row.seats) if (isUsable(seat)) n++;
  return n;
}

export function countSeats(rows: SeatRow[]): number {
  let n = 0;
  for (const row of rows) n += row.seats.length;
  return n;
}

/**
 * Finds the best groups of `k` adjacent seats.
 *
 * Returns a discriminated result rather than throwing, because "no adjacent
 * group" is a normal outcome the UI must explain, not an error.
 */
export function findAdjacentGroups(
  rows: SeatRow[],
  k: number,
  options: FindOptions = {},
): SuggestionResult {
  const limit = options.limit ?? MAX_SUGGESTIONS;

  // Validate against the hall before scanning. These two messages are
  // deliberately distinct: "the hall is too small" and "the show is too full"
  // are different problems for the user.
  const totalSeats = countSeats(rows);
  if (k > totalSeats) {
    return {
      status: 'INSUFFICIENT_SEATS',
      groups: [],
      fallback: [],
      message: `This hall has ${totalSeats} seats.`,
    };
  }

  const available = countAvailable(rows);
  if (k > available) {
    return {
      status: 'INSUFFICIENT_SEATS',
      groups: [],
      fallback: [],
      message:
        available === 0
          ? 'This show is sold out.'
          : `Only ${available} seat${available === 1 ? '' : 's'} left for this show.`,
    };
  }

  const allCandidates: Candidate[] = [];
  for (const row of rows) collectCandidatesForRow(row, k, allCandidates);

  // Category preference is a FILTER, not a penalty.
  //
  // It was originally scored as a 50-point penalty, but the row-preference term
  // is weighted 100 — so a one-row difference always outweighed it and an
  // explicit "premium" request could silently return standard seats. A user who
  // names a category means it; we narrow to matching windows and only fall back
  // to the whole set when none exist, which keeps the request honest while
  // never returning nothing.
  let candidates = allCandidates;
  let narrowedToCategory = false;
  if (options.preferCategory) {
    const matching = allCandidates.filter((c) =>
      c.seats.every((s) => s.category === options.preferCategory),
    );
    if (matching.length > 0) {
      candidates = matching;
      narrowedToCategory = true;
    }
  }

  if (candidates.length === 0) {
    const fallback = buildSplitSuggestion(rows, k);
    return {
      status: 'NO_ADJACENT_GROUP',
      groups: [],
      fallback,
      message: describeSplit(k, fallback),
    };
  }

  const scores = new Map<Candidate, number>();
  for (const candidate of candidates) {
    scores.set(
      candidate,
      scoreWindow(
        { rowIndex: candidate.rowIndex, startIndex: candidate.startIndex, seats: candidate.seats },
        rows,
      ),
    );
  }

  // Deterministic ordering: score, then row, then start position. Determinism
  // matters because non-deterministic output makes tests flaky and makes the
  // demo unrepeatable.
  const sorted = [...candidates].sort((a, b) => {
    const diff = scores.get(a)! - scores.get(b)!;
    if (Math.abs(diff) > 1e-9) return diff;
    if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
    return a.startIndex - b.startIndex;
  });

  // Diversity decides WHICH groups are shown; score decides the ORDER they are
  // shown in, so "ranked" still means ranked.
  const ranked = diversifyRows(dedupeByRun(sorted), limit)
    .sort((a, b) => sorted.indexOf(a) - sorted.indexOf(b))
    .map((c) => toGroup(c, scores.get(c)!));
  const groups = explainGroups(ranked, rows);

  return {
    status: 'OK',
    groups,
    fallback: [],
    message:
      options.preferCategory && !narrowedToCategory
        ? `${describeGroups(k, groups)} No ${options.preferCategory} seats are available together, so these are the next best.`
        : describeGroups(k, groups),
  };
}

function seatRange(group: SeatGroup): string {
  const first = group.seats[0];
  const last = group.seats[group.seats.length - 1];
  return first === last
    ? `${group.rowLabel}${first.seatNumber}`
    : `${group.rowLabel}${first.seatNumber}–${group.rowLabel}${last.seatNumber}`;
}

function describeGroups(k: number, groups: SeatGroup[]): string {
  if (groups.length === 0) return 'No seats found.';
  return `${k} seat${k === 1 ? '' : 's'} found. Best: ${announce(groups[0])}`;
}

function describeSplit(k: number, fallback: SeatGroup[]): string {
  if (fallback.length === 0) {
    return `No ${k} seats are side by side, and we could not find ${k} seats at all.`;
  }
  const parts = fallback.map((g) => `${g.seats.length} in row ${g.rowLabel}`);
  return `No ${k} seats are side by side. Closest option splits you: ${parts.join(', ')}.`;
}

export { seatRange };
