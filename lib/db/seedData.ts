/**
 * The hall, its 200 seats, and four shows — as a function, so the CLI seed and
 * the integration-test setup build exactly the same hall.
 *
 * The hall shape is an assumption, not a requirement from the brief:
 * 10 rows x 20 seats, aisles after positions 4 and 14, three price categories,
 * three blocked seats and four accessible positions.
 *
 * Idempotent: clears bookings, holds, shows and seats first.
 */
import type postgres from 'postgres';
import { ensureUpcomingShows } from './upcomingShows';

export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K'];
const SEATS_PER_ROW = 20;

/** 0-based positions after which a physical aisle runs. */
const AISLE_AFTER_POSITIONS = [4, 14];

/** Rows A-C standard, D-G premium, H-K recliner. */
function categoryForRow(rowIndex: number): 'standard' | 'premium' | 'recliner' {
  if (rowIndex <= 2) return 'standard';
  if (rowIndex <= 6) return 'premium';
  return 'recliner';
}

/** Seats physically out of service — a pillar and two broken recliners. */
const BLOCKED = new Set(['C1', 'C2', 'K20']);

/** Wheelchair positions: ends of the back two rows, beside an aisle. */
const ACCESSIBLE = new Set(['J1', 'J20', 'K1', 'K19']);

export interface SeedCounts {
  seats: number;
  blocked: number;
  accessible: number;
  shows: number;
}

export async function seedDatabase(sql: postgres.Sql): Promise<SeedCounts> {
  let counts: SeedCounts = { seats: 0, blocked: 0, accessible: 0, shows: 0 };

  await sql.begin(async (tx) => {
    // Order matters: children before parents.
    await tx`DELETE FROM seat_holds`;
    await tx`DELETE FROM booking_seats`;
    await tx`DELETE FROM bookings`;
    await tx`DELETE FROM shows`;
    await tx`DELETE FROM seats`;
    await tx`DELETE FROM halls`;

    const [hall] = await tx`
      INSERT INTO halls (name, screen_label, row_count, seats_per_row)
      VALUES ('Hall 1', 'SCREEN', ${ROW_LABELS.length}, ${SEATS_PER_ROW})
      RETURNING id
    `;

    const seatRows: Array<Record<string, unknown>> = [];
    for (let rowIndex = 0; rowIndex < ROW_LABELS.length; rowIndex++) {
      const rowLabel = ROW_LABELS[rowIndex];
      for (let position = 0; position < SEATS_PER_ROW; position++) {
        const seatNumber = position + 1;
        const label = `${rowLabel}${seatNumber}`;
        seatRows.push({
          hall_id: hall.id,
          row_label: rowLabel,
          row_index: rowIndex,
          seat_number: seatNumber,
          position_index: position,
          category: categoryForRow(rowIndex),
          is_blocked: BLOCKED.has(label),
          is_accessible: ACCESSIBLE.has(label),
          aisle_after: AISLE_AFTER_POSITIONS.includes(position),
        });
      }
    }
    await tx`INSERT INTO seats ${tx(seatRows)}`;

    // Shows come from the same rolling top-up the live site uses, so the seed
    // and production can never disagree about what a show looks like.
    const showsAdded = await ensureUpcomingShows(tx);

    counts = { seats: seatRows.length, blocked: BLOCKED.size, accessible: ACCESSIBLE.size, shows: showsAdded };
  });


  return counts;
}
