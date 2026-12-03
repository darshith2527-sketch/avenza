/**
 * The booking service — THE ONLY CODE THAT WRITES BOOKINGS.
 *
 * Routes call it; nothing else inserts into `bookings` or `booking_seats`. One
 * file owns the transaction, so the concurrency guarantee has exactly one place
 * to be correct and one place to review.
 *
 * Division of labour:
 *   - this service validates, prices, and ATTEMPTS the write;
 *   - the partial unique index `one_active_booking_per_seat` DECIDES whether
 *     the write is allowed.
 *
 * The availability pre-check below is a fast path that gives a friendlier error
 * sooner. It is not the guarantee. Delete it and the system stays correct;
 * delete the index and it does not.
 */
import type { Booking, SeatCategory } from '@/types';
import { sql, isUniqueViolation, SEAT_CONFLICT_INDEX } from '@/lib/db/client';
import { seatPricePaise } from '@/lib/utils/money';
import { generateBookingCode } from '@/lib/utils/bookingCode';
import { AppError } from '@/lib/validation/errors';
import { bookingCodeSchema, createBookingSchema, parse, type CreateBookingInput } from '@/lib/validation/schemas';

const IDEMPOTENCY_INDEX = 'bookings_idempotency_key_key';
const CODE_INDEX = 'bookings_code_key';
const DEADLOCK = '40P01';
const MAX_CODE_ATTEMPTS = 3;

export interface CreateBookingResult {
  booking: Booking;
  /** True when this request repeated an idempotency key that already succeeded. */
  replayed: boolean;
}

interface SeatInfo {
  id: string;
  label: string;
  category: SeatCategory;
  is_blocked: boolean;
}

function constraintOf(err: unknown): string | undefined {
  return (err as { constraint_name?: string } | null)?.constraint_name;
}

function errCode(err: unknown): string | undefined {
  return (err as { code?: string } | null)?.code;
}

function listLabels(labels: string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}

/** Labels of the requested seats that currently have an active booking. */
async function takenLabels(showId: string, seatIds: string[]): Promise<{ ids: string[]; labels: string[] }> {
  const rows = await sql<{ id: string; label: string }[]>`
    SELECT st.id, st.row_label || st.seat_number AS label
    FROM booking_seats bs
    JOIN seats st ON st.id = bs.seat_id
    WHERE bs.show_id = ${showId} AND bs.seat_id = ANY(${seatIds}) AND bs.status = 'active'
    ORDER BY st.row_index, st.position_index
  `;
  return { ids: rows.map((r) => r.id), labels: rows.map((r) => r.label) };
}

/**
 * `detectedBy` records which layer refused the booking: the fast-path read, or
 * the unique index. It exists so the concurrency tests can prove the index
 * alone is sufficient, and so the demo can show which one fired.
 */
function conflictError(
  ids: string[],
  labels: string[],
  detectedBy: 'precheck' | 'index',
  requestedCount: number,
): AppError {
  const verb = labels.length === 1 ? 'was' : 'were';
  // Only mention "your other seats" when some actually survived.
  const tail = labels.length < requestedCount ? ' Your other seats are still selected.' : '';
  return new AppError(
    'SEAT_CONFLICT',
    labels.length > 0
      ? `${listLabels(labels)} ${verb} just taken by another customer.${tail}`
      : 'Some of your seats were just taken by another customer.',
    { conflictingSeatIds: ids, conflictingSeatLabels: labels, detectedBy },
  );
}

/**
 * Turns the fast-path pre-check off. Used ONLY by the concurrency tests, to
 * prove that the unique index alone prevents double booking — i.e. that the
 * pre-check is an optimisation and not part of the guarantee.
 */
function precheckEnabled(): boolean {
  return process.env.SEATSURE_DISABLE_PRECHECK !== '1';
}

/**
 * Creates a booking, all-or-nothing.
 *
 * Every seat commits together or none do: there is no state in which 3 of 4
 * seats were booked. That is a property of the transaction. That no seat is
 * ever booked twice is a property of the index.
 */
export async function createBooking(rawInput: unknown): Promise<CreateBookingResult> {
  const input = parse(createBookingSchema, rawInput);

  // Idempotency: a repeated key returns the original booking instead of
  // creating a second one. Checked first so a retry after an ambiguous timeout
  // can never double-book the user against themselves.
  const replay = await findByIdempotencyKey(input);
  if (replay) return { booking: replay, replayed: true };

  for (let attempt = 1; ; attempt++) {
    try {
      const code = await insertBooking(input);
      const booking = await getBooking(code);
      return { booking, replayed: false };
    } catch (err) {
      // Before reporting a seat conflict, check whether the conflict is with
      // OURSELVES. Two copies of one request (a double-click, a retry after a
      // timeout) race: the first commits, and the second then finds "its"
      // seats taken — by its own booking. Without this check the user would be
      // told their seats were taken by another customer when they in fact got
      // them. Found by CON-04.
      const conflict =
        (err instanceof AppError && err.code === 'SEAT_CONFLICT') ||
        (isUniqueViolation(err) && constraintOf(err) === SEAT_CONFLICT_INDEX);
      if (conflict) {
        const own = await findByIdempotencyKey(input);
        if (own) return { booking: own, replayed: true };
      }

      if (err instanceof AppError) throw err;

      if (isUniqueViolation(err)) {
        const constraint = constraintOf(err);

        // Someone else got there first. The transaction has rolled back, so
        // NOTHING was written for this request; work out exactly which seats
        // were lost so the user is told precisely.
        if (constraint === SEAT_CONFLICT_INDEX) {
          const taken = await takenLabels(input.showId, input.seatIds);
          throw conflictError(taken.ids, taken.labels, 'index', input.seatIds.length);
        }

        // Two requests with the same idempotency key raced, and the other one
        // won. Return its booking: from the user's side, this IS that booking.
        if (constraint === IDEMPOTENCY_INDEX) {
          const winner = await findByIdempotencyKey(input);
          if (winner) return { booking: winner, replayed: true };
        }

        // A booking-code collision (≈1 in a billion). Generate a new one.
        if (constraint === CODE_INDEX && attempt < MAX_CODE_ATTEMPTS) continue;
      }

      // Seats are inserted in sorted order, so a deadlock should be impossible;
      // if one happens anyway, Postgres has already aborted us cleanly. Retry
      // once — the retry will either succeed or hit the index honestly.
      if (errCode(err) === DEADLOCK && attempt < 2) continue;

      throw err;
    }
  }
}

/** The transaction. Returns the new booking code. */
async function insertBooking(input: CreateBookingInput): Promise<string> {
  // Sorted, so every transaction touching overlapping seats acquires the index
  // entries in the same order. Two bookings for {F8, F12} and {F12, F8} would
  // otherwise each lock one seat and wait forever on the other.
  const seatIds = [...input.seatIds].sort();

  return sql.begin(async (tx) => {
    const [show] = await tx<{ id: string; hall_id: string; starts_at: Date; base_price_paise: number }[]>`
      SELECT id, hall_id, starts_at, base_price_paise FROM shows
      WHERE id = ${input.showId} AND is_active
    `;
    if (!show) throw new AppError('SHOW_NOT_FOUND', "This show isn't available.");
    if (show.starts_at.getTime() <= Date.now()) {
      throw new AppError('SHOW_STARTED', 'This show has already started.');
    }

    // Every seat must exist AND belong to this show's hall. A valid seat ID
    // from a different hall is still an invalid seat for this booking.
    const seats = await tx<SeatInfo[]>`
      SELECT id, row_label || seat_number AS label, category, is_blocked
      FROM seats
      WHERE id = ANY(${seatIds}) AND hall_id = ${show.hall_id}
    `;
    if (seats.length !== seatIds.length) {
      throw new AppError('INVALID_SEAT', "One of those seats doesn't exist for this show.");
    }
    const blocked = seats.filter((s) => s.is_blocked).map((s) => s.label);
    if (blocked.length > 0) {
      throw new AppError('INVALID_SEAT', `${listLabels(blocked)} isn't available for booking.`, {
        blockedSeatLabels: blocked,
      });
    }

    // Live holds owned by someone else (Phase 6b). Expired holds are ignored
    // by the predicate, so a dead cleanup job can never lock a seat.
    const held = await tx<{ label: string }[]>`
      SELECT st.row_label || st.seat_number AS label
      FROM seat_holds h JOIN seats st ON st.id = h.seat_id
      WHERE h.show_id = ${input.showId} AND h.seat_id = ANY(${seatIds})
        AND h.expires_at > now()
        AND h.session_id IS DISTINCT FROM ${input.sessionId ?? null}
    `;
    if (held.length > 0) {
      const labels = held.map((h) => h.label);
      throw new AppError(
        'SEAT_HELD',
        `${listLabels(labels)} ${labels.length === 1 ? 'is' : 'are'} being booked by someone else. Try again in a few minutes.`,
        { heldSeatLabels: labels },
      );
    }

    // Fast path: an obvious conflict gets a precise message without even
    // attempting the insert. NOT the guarantee — a request can still slip in
    // between this read and the insert below, and the index catches that.
    const already = precheckEnabled()
      ? await tx<{ id: string; label: string }[]>`
          SELECT st.id, st.row_label || st.seat_number AS label
          FROM booking_seats bs JOIN seats st ON st.id = bs.seat_id
          WHERE bs.show_id = ${input.showId} AND bs.seat_id = ANY(${seatIds}) AND bs.status = 'active'
          ORDER BY st.row_index, st.position_index
        `
      : [];
    if (already.length > 0) {
      throw conflictError(already.map((a) => a.id), already.map((a) => a.label), 'precheck', seatIds.length);
    }

    // Prices come from the server, never the client.
    const priced = seatIds.map((id) => {
      const seat = seats.find((s) => s.id === id)!;
      return { seatId: id, pricePaise: seatPricePaise(show.base_price_paise, seat.category) };
    });
    const total = priced.reduce((sum, p) => sum + p.pricePaise, 0);

    const code = generateBookingCode();
    const [booking] = await tx<{ id: string }[]>`
      INSERT INTO bookings (code, show_id, customer_name, customer_phone, total_paise, idempotency_key)
      VALUES (${code}, ${input.showId}, ${input.customerName}, ${input.customerPhone}, ${total}, ${input.idempotencyKey})
      RETURNING id
    `;

    // ONE multi-row insert for all seats. This is the statement the partial
    // unique index arbitrates: if any seat already has an active row, it
    // raises, and the whole transaction — booking row included — rolls back.
    await tx`
      INSERT INTO booking_seats ${tx(
        priced.map((p) => ({
          booking_id: booking.id,
          show_id: input.showId,
          seat_id: p.seatId,
          price_paise: p.pricePaise,
          status: 'active',
        })),
      )}
    `;

    // The caller's own holds on these seats are now redundant.
    if (input.sessionId) {
      await tx`
        DELETE FROM seat_holds
        WHERE show_id = ${input.showId} AND seat_id = ANY(${seatIds}) AND session_id = ${input.sessionId}
      `;
    }

    return code;
  });
}

/**
 * Looks up a prior booking made with this idempotency key. If the key was used
 * for a DIFFERENT set of seats, that is a client bug, not a retry — refuse it
 * rather than silently returning someone's earlier booking for the wrong seats.
 */
async function findByIdempotencyKey(input: CreateBookingInput): Promise<Booking | null> {
  const [prior] = await sql<{ code: string; show_id: string; seat_ids: string[] }[]>`
    SELECT b.code, b.show_id, array_agg(bs.seat_id::text ORDER BY bs.seat_id) AS seat_ids
    FROM bookings b JOIN booking_seats bs ON bs.booking_id = b.id
    WHERE b.idempotency_key = ${input.idempotencyKey}
    GROUP BY b.id
  `;
  if (!prior) return null;

  const sameRequest =
    prior.show_id === input.showId &&
    prior.seat_ids.length === input.seatIds.length &&
    [...input.seatIds].sort().every((id, i) => id === prior.seat_ids[i]);
  if (!sameRequest) {
    throw new AppError('VALIDATION_FAILED', 'This request was already used for a different booking. Please refresh and try again.');
  }
  return getBooking(prior.code);
}

export async function getBooking(rawCode: string): Promise<Booking> {
  const code = parse(bookingCodeSchema, rawCode);

  const rows = await sql<
    {
      code: string;
      show_id: string;
      title: string;
      starts_at: Date;
      customer_name: string;
      total_paise: number;
      status: 'active' | 'cancelled';
      created_at: Date;
      seat_id: string;
      label: string;
      category: SeatCategory;
      price_paise: number;
    }[]
  >`
    SELECT b.code, b.show_id, s.title, s.starts_at, b.customer_name, b.total_paise,
           b.status, b.created_at,
           st.id AS seat_id, st.row_label || st.seat_number AS label, st.category, bs.price_paise
    FROM bookings b
    JOIN shows s ON s.id = b.show_id
    JOIN booking_seats bs ON bs.booking_id = b.id
    JOIN seats st ON st.id = bs.seat_id
    WHERE b.code = ${code}
    ORDER BY st.row_index, st.position_index
  `;
  if (rows.length === 0) {
    throw new AppError('BOOKING_NOT_FOUND', `We couldn't find booking ${code}.`);
  }

  const first = rows[0];
  return {
    code: first.code,
    showId: first.show_id,
    showTitle: first.title,
    startsAt: first.starts_at.toISOString(),
    customerName: first.customer_name,
    seats: rows.map((r) => ({ seatId: r.seat_id, label: r.label, category: r.category, pricePaise: r.price_paise })),
    totalPaise: first.total_paise,
    status: first.status,
    createdAt: first.created_at.toISOString(),
  };
}

/**
 * Cancels a booking and releases its seats in one transaction.
 *
 * A status change, never a DELETE: the rows drop out of the partial index, so
 * the seats are bookable again on the very next read, and history survives.
 * Idempotent — cancelling an already-cancelled booking succeeds and changes
 * nothing, so a double-click is harmless.
 */
export async function cancelBooking(rawCode: string): Promise<{ booking: Booking; seatsReleased: number }> {
  const code = parse(bookingCodeSchema, rawCode);

  const released = await sql.begin(async (tx) => {
    const [booking] = await tx<{ id: string }[]>`
      UPDATE bookings SET status = 'cancelled', cancelled_at = now()
      WHERE code = ${code} AND status = 'active'
      RETURNING id
    `;
    if (!booking) return 0;
    const seats = await tx`
      UPDATE booking_seats SET status = 'cancelled'
      WHERE booking_id = ${booking.id} AND status = 'active'
      RETURNING id
    `;
    return seats.length;
  });

  // Throws BOOKING_NOT_FOUND for unknown codes, after the no-op update above.
  const booking = await getBooking(code);
  return { booking, seatsReleased: released };
}
