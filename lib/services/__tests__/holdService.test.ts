/** Seat holds: races, expiry, and how holds interact with booking. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db/client';
import { holdSeats, releaseHolds } from '../holdService';
import { createBooking } from '../bookingService';
import { getAvailability } from '../availability';
import { AppError } from '@/lib/validation/errors';
import { clearBookings, firstShowId, seatIds } from '../../../test/helpers';

const book = (showId: string, ids: string[], sessionId?: string) =>
  createBooking({ showId, seatIds: ids, customerName: 'H', customerPhone: '9000000000', idempotencyKey: randomUUID(), sessionId });

const code = async (p: Promise<unknown>) => {
  try { await p; return 'OK'; } catch (e) { if (e instanceof AppError) return e.code; throw e; }
};

describe('seat holds', () => {
  let showId: string;
  beforeEach(async () => {
    await clearBookings();
    await sql`DELETE FROM seat_holds`;
    showId = await firstShowId();
  });
  afterAll(async () => { await sql`DELETE FROM seat_holds`; });

  it('20 sessions racing for one seat: exactly one wins', async () => {
    const [seat] = await seatIds(['E10']);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => code(holdSeats({ showId, seatIds: [seat], sessionId: `session-${i}-xx` }))),
    );
    expect(results.filter((r) => r === 'OK')).toHaveLength(1);
    expect(results.filter((r) => r === 'SEAT_HELD')).toHaveLength(19);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM seat_holds`;
    expect(n).toBe(1);
  });

  it('a held seat shows as held to others and available to the holder', async () => {
    const [seat] = await seatIds(['E11']);
    await holdSeats({ showId, seatIds: [seat], sessionId: 'holder-aaaa' });
    const find = (a: Awaited<ReturnType<typeof getAvailability>>) => a.rows.flatMap((r) => r.seats).find((s) => s.id === seat)!;
    expect(find(await getAvailability(showId, 'someone-else')).status).toBe('held');
    expect(find(await getAvailability(showId, 'holder-aaaa')).status).toBe('available');
  });

  it('others cannot book a held seat; the holder can, and the hold is cleared', async () => {
    const [seat] = await seatIds(['E12']);
    await holdSeats({ showId, seatIds: [seat], sessionId: 'holder-bbbb' });
    expect(await code(book(showId, [seat], 'intruder-cc'))).toBe('SEAT_HELD');
    expect(await code(book(showId, [seat], 'holder-bbbb'))).toBe('OK');
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM seat_holds`;
    expect(n).toBe(0);
  });

  it('an expired hold can be taken by someone else', async () => {
    const [seat] = await seatIds(['E13']);
    await holdSeats({ showId, seatIds: [seat], sessionId: 'old-holder-1' }, 1);
    expect(await code(holdSeats({ showId, seatIds: [seat], sessionId: 'new-holder-1' }))).toBe('SEAT_HELD');
    await sql`UPDATE seat_holds SET expires_at = now() - interval '1 second'`;
    expect(await code(holdSeats({ showId, seatIds: [seat], sessionId: 'new-holder-1' }))).toBe('OK');
    expect(await code(book(showId, [seat], 'old-holder-1'))).toBe('SEAT_HELD');
  });

  it('cannot hold a booked seat; holding replaces previous holds; release frees seats', async () => {
    const [a, b] = await seatIds(['F1', 'F2']);
    await book(showId, [a]);
    expect(await code(holdSeats({ showId, seatIds: [a], sessionId: 'sess-dddd' }))).toBe('SEAT_CONFLICT');
    await holdSeats({ showId, seatIds: [b], sessionId: 'sess-dddd' });
    await holdSeats({ showId, seatIds: [], sessionId: 'sess-dddd' });
    expect(await code(holdSeats({ showId, seatIds: [b], sessionId: 'sess-eeee' }))).toBe('OK');
    await releaseHolds(showId, 'sess-eeee');
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM seat_holds`;
    expect(n).toBe(0);
  });
});
