/**
 * Phase 6 — the race, deliberately provoked, against real Postgres.
 *
 * Every scenario runs TWICE:
 *
 *   1. with the fast-path pre-check ON  — the system as it ships;
 *   2. with the pre-check OFF           — so the ONLY thing standing between
 *      two requests and a double booking is the partial unique index.
 *
 * If run 2 passes, the index alone is sufficient, and the pre-check is proven
 * to be an optimisation rather than part of the guarantee.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from '@/lib/db/client';
import { createBooking } from '../bookingService';
import { AppError } from '@/lib/validation/errors';
import { activeRowsFor, clearBookings, firstShowId, seatIds } from '../../../test/helpers';

type Outcome =
  | { ok: true; code: string; seats: string[] }
  | { ok: false; code: string; labels: string[]; detectedBy?: string };

async function attempt(showId: string, ids: string[], idempotencyKey = randomUUID()): Promise<Outcome> {
  try {
    const { booking } = await createBooking({
      showId,
      seatIds: ids,
      customerName: 'Racer',
      customerPhone: '9000000000',
      idempotencyKey,
    });
    return { ok: true, code: booking.code, seats: booking.seats.map((s) => s.label) };
  } catch (err) {
    if (!(err instanceof AppError)) throw err; // a raw DB error here is a real failure
    return {
      ok: false,
      code: err.code,
      labels: (err.details?.conflictingSeatLabels as string[]) ?? [],
      detectedBy: err.details?.detectedBy as string | undefined,
    };
  }
}

afterAll(() => sql.end());

describe.each([
  ['pre-check ON', false],
  ['pre-check OFF — index only', true],
])('concurrency (%s)', (_label, indexOnly) => {
  beforeEach(async () => {
    await clearBookings();
    if (indexOnly) vi.stubEnv('SEATSURE_DISABLE_PRECHECK', '1');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('CON-01: two simultaneous requests for one seat → exactly one booking', async () => {
    const show = await firstShowId();
    const ids = await seatIds(['F8']);

    const results = await Promise.all([attempt(show, ids), attempt(show, ids)]);
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);

    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    expect(losses[0].code).toBe('SEAT_CONFLICT');
    expect(await activeRowsFor(show, ids)).toBe(1);
    if (indexOnly) expect(losses.every((l) => !l.ok && l.detectedBy === 'index')).toBe(true);
  });

  it('CON-02: partial overlap → one full success, one full rejection, ZERO rows for the loser', async () => {
    const show = await firstShowId();
    const a = await seatIds(['F8', 'F9', 'F10', 'F11']);
    const b = await seatIds(['F10', 'F11', 'F12', 'F13']);

    const [ra, rb] = await Promise.all([attempt(show, a), attempt(show, b)]);
    expect([ra.ok, rb.ok].filter(Boolean)).toHaveLength(1);

    const winner = ra.ok ? ra : rb;
    const loser = ra.ok ? rb : ra;
    const loserIds = ra.ok ? b : a;
    const loserOnly = loserIds.filter((id) => !(ra.ok ? a : b).includes(id));

    // The loser is told about the overlap only — F10 and F11 — not seats it
    // never lost.
    expect(loser.ok).toBe(false);
    if (!loser.ok) expect(loser.labels.sort()).toEqual(['F10', 'F11']);
    // Atomicity: the loser's non-overlapping seats (F8/F9 or F12/F13) must NOT
    // have been booked. A system that booked half the group would pass CON-01
    // and still be broken; this is the test that catches it.
    expect(await activeRowsFor(show, loserOnly)).toBe(0);
    expect(winner.ok && winner.seats).toHaveLength(4);
    expect(await activeRowsFor(show, [...new Set([...a, ...b])])).toBe(4);
  });

  it('CON-03: 20 parallel requests for the same 4 seats → 1 booking, 19 conflicts, 4 rows', async () => {
    const show = await firstShowId();
    const ids = await seatIds(['G9', 'G10', 'G11', 'G12']);

    const results = await Promise.all(Array.from({ length: 20 }, () => attempt(show, ids)));
    const wins = results.filter((r) => r.ok);
    const conflicts = results.filter((r) => !r.ok && r.code === 'SEAT_CONFLICT');

    expect(wins).toHaveLength(1);
    expect(conflicts).toHaveLength(19);
    expect(await activeRowsFor(show, ids)).toBe(4);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM bookings`;
    expect(n).toBe(1); // no orphaned booking rows from the 19 rollbacks
  });

  it('CON-04: the same idempotency key sent 5 times at once → one booking, same code for all', async () => {
    const show = await firstShowId();
    const ids = await seatIds(['H3', 'H4']);
    const key = randomUUID();

    const results = await Promise.all(Array.from({ length: 5 }, () => attempt(show, ids, key)));

    expect(results.every((r) => r.ok)).toBe(true);
    const codes = new Set(results.map((r) => (r.ok ? r.code : '')));
    expect(codes.size).toBe(1);
    const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM bookings`;
    expect(n).toBe(1);
  });

  it('CON-05: opposite seat orders never deadlock — sorted inserts make every lock order identical', async () => {
    const show = await firstShowId();
    const [x, y] = await seatIds(['E2', 'E17']);

    for (let round = 0; round < 10; round++) {
      await clearBookings();
      const results = await Promise.all([attempt(show, [x, y]), attempt(show, [y, x])]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      // A deadlock would surface as a raw error (attempt() rethrows non-AppErrors)
      // or as something other than a clean SEAT_CONFLICT.
      expect(results.filter((r) => !r.ok).every((r) => r.code === 'SEAT_CONFLICT')).toBe(true);
    }
  });
});
