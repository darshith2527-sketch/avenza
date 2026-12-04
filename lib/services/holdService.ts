/**
 * Temporary seat holds: "these seats are mine for 5 minutes while I check out".
 *
 * A hold REPLACES the session's previous holds for the show, all-or-nothing:
 * if any requested seat is booked, blocked or live-held by another session,
 * the transaction rolls back and the caller keeps nothing new.
 *
 * Race safety comes from the unique (show_id, seat_id) index plus an upsert
 * that only takes over a row when it has expired or already belongs to the
 * caller. Two sessions racing for one seat: exactly one upsert writes the row.
 * Expiry is lazy — reads ignore expired rows, so no cleanup job is needed.
 */
import { z } from 'zod';
import { sql } from '@/lib/db/client';
import { AppError } from '@/lib/validation/errors';
import { parse } from '@/lib/validation/schemas';
import { MAX_SEATS_PER_BOOKING } from '@/lib/allocation/findAdjacentGroups';

export const HOLD_SECONDS = 5 * 60;

const holdSchema = z.object({
  showId: z.string().uuid(),
  seatIds: z
    .array(z.string().uuid())
    .max(MAX_SEATS_PER_BOOKING, `You can hold up to ${MAX_SEATS_PER_BOOKING} seats.`)
    .refine((ids) => new Set(ids).size === ids.length, 'The same seat was selected twice.'),
  sessionId: z.string().min(8).max(100),
});

export interface HoldResult {
  seatIds: string[];
  expiresAt: string | null;
}

export async function holdSeats(raw: unknown, ttlSeconds = HOLD_SECONDS): Promise<HoldResult> {
  const input = parse(holdSchema, raw);
  const seatIds = [...input.seatIds].sort();

  return sql.begin(async (tx) => {
    const [show] = await tx<{ hall_id: string; started: boolean }[]>`
      SELECT hall_id, starts_at <= now() AS started FROM shows WHERE id = ${input.showId} AND is_active`;
    if (!show) throw new AppError('SHOW_NOT_FOUND', "This show isn't available.");
    if (show.started) throw new AppError('SHOW_STARTED', 'This show has already started.');

    // Replace, don't accumulate: drop this session's holds for the show first.
    await tx`DELETE FROM seat_holds WHERE show_id = ${input.showId} AND session_id = ${input.sessionId}`;
    if (seatIds.length === 0) return { seatIds: [], expiresAt: null };

    const seats = await tx<{ id: string; label: string; is_blocked: boolean; booked: boolean }[]>`
      SELECT st.id, st.row_label || st.seat_number AS label, st.is_blocked,
             EXISTS (SELECT 1 FROM booking_seats bs
                     WHERE bs.show_id = ${input.showId} AND bs.seat_id = st.id AND bs.status = 'active') AS booked
      FROM seats st WHERE st.hall_id = ${show.hall_id} AND st.id = ANY(${seatIds})`;
    if (seats.length !== seatIds.length) throw new AppError('INVALID_SEAT', "One of those seats doesn't exist for this show.");
    const gone = seats.filter((s) => s.is_blocked || s.booked).map((s) => s.label);
    if (gone.length) throw new AppError('SEAT_CONFLICT', `Already booked: ${gone.join(', ')}.`, { seats: gone });

    const won = await tx<{ seat_id: string }[]>`
      INSERT INTO seat_holds (show_id, seat_id, session_id, expires_at)
      SELECT ${input.showId}, unnest(${seatIds}::uuid[]), ${input.sessionId}, now() + make_interval(secs => ${ttlSeconds})
      ON CONFLICT (show_id, seat_id) DO UPDATE
        SET session_id = excluded.session_id, expires_at = excluded.expires_at
        WHERE seat_holds.expires_at <= now() OR seat_holds.session_id = excluded.session_id
      RETURNING seat_id`;

    if (won.length !== seatIds.length) {
      const wonSet = new Set(won.map((w) => w.seat_id));
      const lost = seats.filter((s) => !wonSet.has(s.id)).map((s) => s.label);
      throw new AppError('SEAT_HELD', `Someone else is checking out ${lost.join(', ')}. Pick other seats.`, { seats: lost });
    }
    const [{ expires_at }] = await tx<{ expires_at: Date }[]>`
      SELECT min(expires_at) AS expires_at FROM seat_holds WHERE show_id = ${input.showId} AND session_id = ${input.sessionId}`;
    return { seatIds, expiresAt: expires_at.toISOString() };
  });
}

export async function releaseHolds(showId: string, sessionId: string): Promise<void> {
  parse(holdSchema, { showId, seatIds: [], sessionId });
  await sql`DELETE FROM seat_holds WHERE show_id = ${showId} AND session_id = ${sessionId}`;
}
