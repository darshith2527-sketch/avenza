/**
 * Ranks candidate seat groups. Lower is better.
 *
 * Everything subjective about "which seats would a human want" lives here, in
 * one pure function, so it can be tuned without touching the search and
 * explained without hedging.
 *
 * The score is computed from a BREAKDOWN, and the explanation shown to the user
 * is built from that same breakdown (see explain.ts). That is deliberate: if
 * the reasons were derived separately they could disagree with the ranking, and
 * the explanation would be decoration rather than information.
 */
import type { Seat, SeatCategory, SeatRow } from '@/types';

export interface ScoringPrefs {
  /** When set, only groups entirely in this category are ranked, if any exist. */
  preferCategory?: SeatCategory;
}

/** Weights, in priority order. Exported so tests can assert the ordering. */
export const WEIGHTS = {
  row: 100,
  centre: 30,
  /**
   * A tie-breaker only. Shifting a window by one seat costs 30/rowWidth
   * (1.5 in a 20-seat row), so a bonus of 1 can choose between near-equal
   * positions but can never pull a group off-centre. It was originally 5,
   * which let an aisle seat beat a perfectly centred block.
   */
  aisleBonus: -1,
} as const;

/**
 * The ideal viewing row, as a fraction of the hall depth.
 *
 * 0.6 puts it just behind the middle, the usual sweet spot in a small hall.
 * This is an assumption, not a measured fact — it is a single constant
 * precisely so it is easy to change.
 */
export const IDEAL_ROW_FRACTION = 0.6;

export interface ScorableWindow {
  rowIndex: number;
  startIndex: number;
  seats: Seat[];
}

/** Every intermediate fact the score is built from. */
export interface ScoreBreakdown {
  score: number;
  rowCost: number;
  centreCost: number;
  aisleBonus: number;
  /** Rows between this window and the ideal row. 0 = the ideal row. */
  rowDistance: number;
  /** Negative = in front of the ideal row (closer to screen). */
  rowOffset: number;
  rowCount: number;
  /** |window midpoint − row midpoint| as a fraction of row width. */
  centreOffset: number;
  /** Window midpoint − row midpoint, in seats. Negative = left of centre. */
  centreSigned: number;
  /** Either end of the window within 2 seats of a row edge. */
  nearRowEnd: boolean;
  touchesAisle: boolean;
  categories: SeatCategory[];
}

export function idealRowIndex(rowCount: number): number {
  return Math.floor(rowCount * IDEAL_ROW_FRACTION);
}

/**
 * True when either end of the window touches an aisle or a row edge — groups
 * tend to like easy exit, so this earns a small discount.
 */
function touchesAisle(win: ScorableWindow, row: SeatRow | undefined): boolean {
  if (!row) return false;
  const last = win.seats[win.seats.length - 1];
  if (last.aisleAfter) return true;
  if (win.startIndex === 0) return true;
  if (win.startIndex + win.seats.length >= row.seats.length) return true;
  const before = row.seats[win.startIndex - 1];
  return before ? before.aisleAfter : false;
}

export function scoreBreakdown(win: ScorableWindow, rows: SeatRow[]): ScoreBreakdown {
  const row = rows.find((r) => r.rowIndex === win.rowIndex);
  const rowWidth = row ? row.seats.length : 1;
  const ideal = idealRowIndex(rows.length);

  // 1. Row preference — weighted heaviest, so a well-placed row beats a
  //    well-centred position in a bad row.
  const rowOffset = win.rowIndex - ideal;
  const rowDistance = Math.abs(rowOffset);
  const rowCost = rowDistance * WEIGHTS.row;

  // 2. Horizontal centrality, normalised so it cannot rival the row term.
  const windowMid = win.startIndex + (win.seats.length - 1) / 2;
  const rowMid = (rowWidth - 1) / 2;
  const centreSigned = windowMid - rowMid;
  const centreOffset = Math.abs(centreSigned) / rowWidth;
  const centreCost = centreOffset * WEIGHTS.centre;

  // 3. Aisle access — a small discount, never enough to override row choice.
  const aisle = touchesAisle(win, row);
  const aisleBonus = aisle ? WEIGHTS.aisleBonus : 0;

  const endIndex = win.startIndex + win.seats.length - 1;
  const nearRowEnd = win.startIndex <= 1 || endIndex >= rowWidth - 2;

  const categories = [...new Set(win.seats.map((s) => s.category))];

  return {
    score: rowCost + centreCost + aisleBonus,
    rowCost,
    centreCost,
    aisleBonus,
    rowDistance,
    rowOffset,
    rowCount: rows.length,
    centreOffset,
    centreSigned,
    nearRowEnd,
    touchesAisle: aisle,
    categories,
  };
}

/**
 * The ranking score. Category preference is NOT a term here — it is applied as
 * a filter before scoring (see findAdjacentGroups for why a penalty failed).
 */
export function scoreWindow(win: ScorableWindow, rows: SeatRow[]): number {
  return scoreBreakdown(win, rows).score;
}
