/**
 * Phase 5 — the booking service against real Postgres.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db/client';
import { cancelBooking, createBooking, getBooking } from '../bookingService';
import { getAvailability } from '../availability';
import { AppError } from '@/lib/validation/errors';
import { seatPricePaise } from '@/lib/utils/money';
import { activeRowsFor, clearBookings, firstShowId, seatIds } from '../../../test/helpers';

async function request(labels: string[], overrides: Record<string, unknown> = {}) {
  return {
    showId: await firstShowId(),
    seatIds: await seatIds(labels),
    customerName: 'Asha Rao',
    customerPhone: '98765 43210',
    idempotencyKey: randomUUID(),
    ...overrides,
  };
}

async function expectError(promise: Promise<unknown>, code: string) {
  const err: unknown = await promise.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
  return err as AppError;
}

beforeEach(clearBookings);
afterAll(() => sql.end());

describe('createBooking', () => {
  it('TC-05: books 4 seats in one booking with a well-formed code', async () => {
    const { booking, replayed } = await createBooking(await request(['F8', 'F9', 'F10', 'F11']));

    expect(replayed).toBe(false);
    expect(booking.code).toMatch(/^AV-[2-9A-HJ-NP-Z]{6}$/);
    expect(booking.seats.map((s) => s.label)).toEqual(['F8', 'F9', 'F10', 'F11']);
    expect(booking.status).toBe('active');
    expect(await activeRowsFor(booking.showId, booking.seats.map((s) => s.seatId))).toBe(4);
  });

  it('TC-06: the booking is visible to a fresh availability read', async () => {
    const { booking } = await createBooking(await request(['G1', 'G2']));
    const a = await getAvailability(booking.showId);
    const g = a.rows.find((r) => r.rowLabel === 'G')!;
    expect(g.seats[0].status).toBe('booked');
    expect(g.seats[1].status).toBe('booked');
    expect(g.seats[2].status).toBe('available');
  });

  it('prices are computed by the server; a client-sent price is ignored', async () => {
    const input = await request(['A1', 'E1', 'H1'], { totalPaise: 1, pricePaise: 1 });
    const { booking } = await createBooking(input);
    const a = await getAvailability(input.showId);
    const base = a.show.basePricePaise;
    const expected = seatPricePaise(base, 'standard') + seatPricePaise(base, 'premium') + seatPricePaise(base, 'recliner');

    expect(booking.totalPaise).toBe(expected);
    expect(booking.totalPaise).not.toBe(1);
  });

  it('TC-08: rebooking a taken seat is a 409 naming that seat, and writes nothing', async () => {
    await createBooking(await request(['F8']));
    const err = await expectError(createBooking(await request(['F7', 'F8'])), 'SEAT_CONFLICT');

    expect(err.status).toBe(409);
    expect(err.message).toContain('F8');
    expect(err.message).not.toContain('F7');
    expect(err.details?.conflictingSeatLabels).toEqual(['F8']);
    expect(err.message).toMatch(/other seats are still selected/);
    // F7 was requested alongside F8 but must NOT have been booked.
    const [f7] = await seatIds(['F7']);
    expect(await activeRowsFor(await firstShowId(), [f7])).toBe(0);
  });

  it('when every requested seat is taken, the message does not mention "other seats"', async () => {
    await createBooking(await request(['F8', 'F9']));
    const err = await expectError(createBooking(await request(['F8', 'F9'])), 'SEAT_CONFLICT');
    expect(err.message).toBe('F8 and F9 were just taken by another customer.');
  });

  it('TC-11: the same idempotency key twice returns the same booking, not a second one', async () => {
    const input = await request(['D3', 'D4']);
    const first = await createBooking(input);
    const second = await createBooking(input);

    expect(second.replayed).toBe(true);
    expect(second.booking.code).toBe(first.booking.code);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM bookings`;
    expect(n).toBe(1);
  });

  it('an idempotency key reused for DIFFERENT seats is refused, not replayed', async () => {
    const input = await request(['D3']);
    await createBooking(input);
    await expectError(
      createBooking({ ...input, seatIds: await seatIds(['D9']) }),
      'VALIDATION_FAILED',
    );
  });

  it('TC-13: bad requests are 400s with a readable message, before any write', async () => {
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ seatIds: [] }, /at least 1 seat/i],
      [{ seatIds: Array(9).fill(randomUUID()) }, /up to 8/i],
      [{ customerName: '   ' }, /enter your name/i],
      [{ customerPhone: '123' }, /valid phone/i],
      [{ idempotencyKey: 'abc' }, /./],
    ];
    for (const [override, message] of cases) {
      const err = await expectError(createBooking(await request(['A1'], override)), 'VALIDATION_FAILED');
      expect(err.status).toBe(400);
      expect(err.message).toMatch(message);
      expect(err.details?.fields).toBeDefined();
    }
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM bookings`;
    expect(n).toBe(0);
  });

  it('the same seat twice in one request is refused', async () => {
    const [id] = await seatIds(['B5']);
    const err = await expectError(createBooking(await request(['B5'], { seatIds: [id, id] })), 'VALIDATION_FAILED');
    expect(err.message).toMatch(/selected twice/i);
  });

  it('TC-16: a seat ID that does not exist is an INVALID_SEAT, not a crash', async () => {
    const input = await request(['A1']);
    await expectError(createBooking({ ...input, seatIds: [randomUUID()] }), 'INVALID_SEAT');
  });

  it('a real seat from ANOTHER hall is invalid for this show', async () => {
    const [hall] = await sql<{ id: string }[]>`
      INSERT INTO halls (name, row_count, seats_per_row) VALUES ('Hall 2 (test)', 1, 1) RETURNING id
    `;
    const [foreign] = await sql<{ id: string }[]>`
      INSERT INTO seats (hall_id, row_label, row_index, seat_number, position_index)
      VALUES (${hall.id}, 'A', 0, 1, 0) RETURNING id
    `;
    try {
      const input = await request(['A1']);
      await expectError(createBooking({ ...input, seatIds: [foreign.id] }), 'INVALID_SEAT');
    } finally {
      await sql`DELETE FROM halls WHERE id = ${hall.id}`;
    }
  });

  it('a blocked seat cannot be booked by a crafted request', async () => {
    const err = await expectError(createBooking(await request(['C1'])), 'INVALID_SEAT');
    expect(err.message).toContain('C1');
  });

  it('TC-25: a show that has started is rejected server-side', async () => {
    const [past] = await sql<{ id: string }[]>`
      INSERT INTO shows (hall_id, title, starts_at, base_price_paise)
      SELECT hall_id, 'Already started', now() - interval '10 minutes', 25000 FROM shows LIMIT 1
      RETURNING id
    `;
    try {
      await expectError(createBooking(await request(['A1'], { showId: past.id })), 'SHOW_STARTED');
    } finally {
      await sql`DELETE FROM shows WHERE id = ${past.id}`;
    }
  });

  it("a seat held by another session is refused; the holder's own booking succeeds and clears the hold", async () => {
    const show = await firstShowId();
    const [seatId] = await seatIds(['E5']);
    await sql`
      INSERT INTO seat_holds (show_id, seat_id, session_id, expires_at)
      VALUES (${show}, ${seatId}, 'alice', now() + interval '5 minutes')
    `;

    await expectError(createBooking(await request(['E5'], { sessionId: 'bob' })), 'SEAT_HELD');
    const { booking } = await createBooking(await request(['E5'], { sessionId: 'alice' }));
    expect(booking.status).toBe('active');
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM seat_holds`;
    expect(n).toBe(0);
  });
});

describe('cancelBooking', () => {
  it('TC-12: cancelling releases the seats; they can be booked again; history is kept', async () => {
    const { booking } = await createBooking(await request(['J5', 'J6']));
    const result = await cancelBooking(booking.code);

    expect(result.seatsReleased).toBe(2);
    expect(result.booking.status).toBe('cancelled');

    const rebooked = await createBooking(await request(['J5', 'J6']));
    expect(rebooked.booking.status).toBe('active');
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM booking_seats`;
    expect(n).toBe(4); // 2 cancelled + 2 active — history preserved
  });

  it('cancelling twice is harmless', async () => {
    const { booking } = await createBooking(await request(['J7']));
    await cancelBooking(booking.code);
    const again = await cancelBooking(booking.code);
    expect(again.seatsReleased).toBe(0);
    expect(again.booking.status).toBe('cancelled');
  });

  it('codes are case-insensitive on lookup; unknown and malformed codes are clean errors', async () => {
    const { booking } = await createBooking(await request(['K5']));
    expect((await getBooking(booking.code.toLowerCase())).code).toBe(booking.code);

    await expectError(getBooking('AV-ZZZZZZ'), 'BOOKING_NOT_FOUND');
    await expectError(getBooking('garbage'), 'VALIDATION_FAILED');
    await expectError(cancelBooking('AV-ZZZZZZ'), 'BOOKING_NOT_FOUND');
  });
});
