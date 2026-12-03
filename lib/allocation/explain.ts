/**
 * Turns a ranked group into a human explanation: "all 4 together in row F,
 * in the best-view row, easy aisle access".
 *
 * Two rules make this an explanation rather than a label:
 *
 *   1. Every reason is read off the same ScoreBreakdown the ranking used, so
 *      the explanation cannot disagree with the order the user sees.
 *   2. Within one result set, each suggestion leads with reasons the previous
 *      suggestions did not use. Three options that all say "good view" give
 *      the user nothing to choose with.
 */
import type { SeatCategory, SeatGroup, SeatRow } from '@/types';
import { idealRowIndex, scoreBreakdown, type ScoreBreakdown } from './scoreWindow';

const CATEGORY_NAME: Record<SeatCategory, string> = {
  standard: 'Standard',
  premium: 'Premium',
  recliner: 'Recliner',
};

/** How many reasons follow the togetherness clause. More reads as justification. */
const MAX_DISTINGUISHING_REASONS = 2;

export function togethernessClause(group: Pick<SeatGroup, 'seats' | 'rowLabel'>): string {
  const k = group.seats.length;
  if (k === 1) return `1 seat in row ${group.rowLabel}`;
  if (k === 2) return `both together in row ${group.rowLabel}`;
  return `all ${k} together in row ${group.rowLabel}`;
}

function rowReason(b: ScoreBreakdown): string {
  const rowIndex = idealRowIndex(b.rowCount) + b.rowOffset;
  if (b.rowDistance === 0) return 'in the best-view row';
  if (b.rowDistance === 1) {
    return b.rowOffset < 0 ? 'one row closer to the screen than ideal' : 'one row behind the best view';
  }
  if (rowIndex === b.rowCount - 1) return 'back row, furthest from the screen';
  if (rowIndex < Math.floor(b.rowCount / 3)) return 'close to the screen';
  return `${b.rowDistance} rows ${b.rowOffset < 0 ? 'in front of' : 'behind'} the best view`;
}

/**
 * Horizontal position, as ONE reason. Centred, at an end, or merely on a side —
 * never two of these at once ("towards the side, left side" says it twice).
 */
function positionReason(b: ScoreBreakdown): string {
  if (b.centreOffset <= 0.15) return 'centred in the row';
  const side = b.centreSigned < 0 ? 'left' : 'right';
  return b.nearRowEnd ? `at the ${side} end of the row` : `${side} of centre`;
}

function categoryReason(b: ScoreBreakdown): string {
  if (b.categories.length === 1) return `all ${CATEGORY_NAME[b.categories[0]]} seats`;
  return `mixed ${b.categories.map((c) => CATEGORY_NAME[c]).join(' and ')}`;
}

/**
 * Every applicable reason for one group, most important first. The order
 * mirrors the score weights: row (100), centrality (30), aisle (tie-break),
 * then category, which does not affect the score but helps a user choose.
 */
export function allReasons(b: ScoreBreakdown): string[] {
  const reasons = [rowReason(b), positionReason(b)];
  if (b.touchesAisle) reasons.push('easy aisle access');
  reasons.push(categoryReason(b));
  return reasons;
}

function seatSpan(group: SeatGroup): string {
  const first = group.seats[0];
  const last = group.seats[group.seats.length - 1];
  return first === last ? `seat ${first.seatNumber}` : `seats ${first.seatNumber}–${last.seatNumber}`;
}

/**
 * Attaches `reasons` to each group of a ranked result set, in place order.
 *
 * Reasons already shown on an earlier suggestion are pushed to the back of the
 * queue, so later suggestions lead with what makes them different. As a last
 * resort — two groups whose every reason matches — the seat span is added,
 * which is always unique and keeps ALG-17's guarantee unconditional.
 */
export function explainGroups(groups: SeatGroup[], rows: SeatRow[]): SeatGroup[] {
  const used = new Set<string>();
  const shownLists: string[] = [];

  return groups.map((group) => {
    const breakdown = scoreBreakdown(
      { rowIndex: group.rowIndex, startIndex: group.startIndex, seats: group.seats },
      rows,
    );
    const candidates = allReasons(breakdown);
    const fresh = candidates.filter((r) => !used.has(r));
    const stale = candidates.filter((r) => used.has(r));
    const picked = [...fresh, ...stale].slice(0, MAX_DISTINGUISHING_REASONS);

    let reasons = [togethernessClause(group), ...picked];
    if (shownLists.includes(reasons.join('|'))) {
      reasons = [...reasons, seatSpan(group)];
    }

    for (const r of picked) used.add(r);
    shownLists.push(reasons.join('|'));

    return { ...group, reasons };
  });
}

/** One sentence for the live region: "4 seats found: row F, seats 8 to 11 — all 4 together…". */
export function announce(group: SeatGroup): string {
  const first = group.seats[0];
  const last = group.seats[group.seats.length - 1];
  const span =
    first === last ? `seat ${first.seatNumber}` : `seats ${first.seatNumber} to ${last.seatNumber}`;
  return `Row ${group.rowLabel}, ${span}: ${group.reasons.join(', ')}.`;
}
