/**
 * The availability service: what is free, right now, for one show.
 *
 * There is no stored seat status anywhere in the schema. Status is DERIVED here,
 * on every read, from three facts:
 *
 *   - the seat is physically blocked          (seats.is_blocked)
 *   - an active booking row exists for it     (booking_seats, status = 'active')
 *   - a live hold exists owned by someone else (seat_holds, expires_at > now())
 *
 * One query, one round trip, no cache. A booking that commits is visible on the
 * very next read; a cancellation needs no compensating update, because the
 * cancelled row simply stops matching the join.
 */
import type { Availability, SeatRow, SeatStatus, Show } from '@/types';
import { sql } from '@/lib/db/client';
import { seatPricePaise } from '@/lib/utils/money';
import { AppError } from '@/lib/validation/errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Rejects malformed IDs before they reach Postgres. Without this, a bad ID
 * produces an "invalid input syntax for type uuid" database error, which would
 * surface as a 500 instead of an honest 404.
 */
export function assertShowId(showId: string): void {
  if (!UUID.test(showId)) {
    throw new AppError('SHOW_NOT_FOUND', "This show isn't available.");
  }
}

interface ShowRecord {
  id: string;
  title: string;
  starts_at: Date;
  base_price_paise: number;
  hall_name: string;
}

function toShow(r: ShowRecord, seatsRemaining: number): Show {
  return {
    id: r.id,
    title: r.title,
    startsAt: r.starts_at.toISOString(),
    hallName: r.hall_name,
    basePricePaise: r.base_price_paise,
    seatsRemaining,
  };
}

/** Upcoming active shows, soonest first, with a live seats-remaining count. Past shows are hidden. */
export async function listShows(): Promise<Show[]> {
  const rows = await sql<(ShowRecord & { seats_remaining: number })[]>`
    SELECT s.id, s.title, s.starts_at, s.base_price_paise, h.name AS hall_name,
           (
             SELECT count(*)::int
             FROM seats st
             WHERE st.hall_id = s.hall_id
               AND NOT st.is_blocked
               AND NOT EXISTS (
                 SELECT 1 FROM booking_seats bs
                 WHERE bs.show_id = s.id AND bs.seat_id = st.id AND bs.status = 'active'
               )
           ) AS seats_remaining
    FROM shows s
    JOIN halls h ON h.id = s.hall_id
    WHERE s.is_active AND s.starts_at > now()
    ORDER BY s.starts_at
  `;
  return rows.map((r) => toShow(r, r.seats_remaining));
}

interface SeatRecord {
  id: string;
  row_label: string;
  row_index: number;
  seat_number: number;
  position_index: number;
  category: 'standard' | 'premium' | 'recliner';
  is_blocked: boolean;
  is_accessible: boolean;
  aisle_after: boolean;
  is_booked: boolean;
  is_held: boolean;
}

/**
 * Status precedence: blocked > booked > held > available.
 *
 * Blocked wins because it is physical — a broken seat cannot be sold whatever
 * the booking table says. A hold owned by the CALLER is not a hold from their
 * point of view; the query already excludes it, so they see the seat as theirs
 * to book.
 */
export function deriveStatus(r: Pick<SeatRecord, 'is_blocked' | 'is_booked' | 'is_held'>): SeatStatus {
  if (r.is_blocked) return 'blocked';
  if (r.is_booked) return 'booked';
  if (r.is_held) return 'held';
  return 'available';
}

/**
 * Every seat in the show's hall with its derived status, grouped into rows in
 * display order.
 *
 * @param sessionId  The caller's hold session, if any. Their own holds are
 *                   shown as available to them and held to everyone else.
 */
export async function getAvailability(showId: string, sessionId?: string): Promise<Availability> {
  assertShowId(showId);

  const [show] = await sql<ShowRecord[]>`
    SELECT s.id, s.title, s.starts_at, s.base_price_paise, h.name AS hall_name
    FROM shows s
    JOIN halls h ON h.id = s.hall_id
    WHERE s.id = ${showId} AND s.is_active
  `;
  if (!show) {
    throw new AppError('SHOW_NOT_FOUND', "This show isn't available.");
  }

  // The partial unique index guarantees at most one active booking row per
  // (show, seat), and the holds table has one row per (show, seat), so these
  // left joins can never fan a seat out into duplicate rows.
  const seats = await sql<SeatRecord[]>`
    SELECT st.id, st.row_label, st.row_index, st.seat_number, st.position_index,
           st.category, st.is_blocked, st.is_accessible, st.aisle_after,
           (bs.id IS NOT NULL) AS is_booked,
           (h.id IS NOT NULL AND h.session_id IS DISTINCT FROM ${sessionId ?? null}) AS is_held
    FROM seats st
    LEFT JOIN booking_seats bs
           ON bs.seat_id = st.id AND bs.show_id = ${showId} AND bs.status = 'active'
    LEFT JOIN seat_holds h
           ON h.seat_id = st.id AND h.show_id = ${showId} AND h.expires_at > now()
    WHERE st.hall_id = (SELECT hall_id FROM shows WHERE id = ${showId})
    ORDER BY st.row_index, st.position_index
  `;

  const rows: SeatRow[] = [];
  let available = 0;

  for (const r of seats) {
    let row = rows.at(-1);
    if (!row || row.rowIndex !== r.row_index) {
      row = { rowLabel: r.row_label, rowIndex: r.row_index, seats: [] };
      rows.push(row);
    }
    const status = deriveStatus(r);
    if (status === 'available') available++;
    row.seats.push({
      id: r.id,
      rowLabel: r.row_label,
      rowIndex: r.row_index,
      seatNumber: r.seat_number,
      positionIndex: r.position_index,
      category: r.category,
      pricePaise: seatPricePaise(show.base_price_paise, r.category),
      status,
      isAccessible: r.is_accessible,
      aisleAfter: r.aisle_after,
    });
  }

  return {
    show: toShow(show, available),
    rows,
    totalSeats: seats.length,
    availableSeats: available,
  };
}
