import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createBooking } from '../bookingService';
import { bookingHistory } from '../historyService';
import { AppError } from '@/lib/validation/errors';
import { clearBookings, firstShowId, seatIds } from '../../../test/helpers';

const book = async (showId: string, labels: string[], phone: string) =>
  (await createBooking({ showId, seatIds: await seatIds(labels), customerName: 'H', customerPhone: phone, idempotencyKey: randomUUID() })).booking;

describe('booking history', () => {
  let showId: string;
  beforeEach(async () => {
    await clearBookings();
    showId = await firstShowId();
  });

  it('lists every booking on the phone once a matching code is given', async () => {
    const a = await book(showId, ['D1'], '98765 43210');
    await book(showId, ['D2'], '9876543210');
    await book(showId, ['D3'], '9000000001'); // someone else
    const list = await bookingHistory('9876543210', a.code);
    expect(list.map((b) => b.seats).sort()).toEqual(['D1', 'D2']);
  });

  it('refuses a phone number without a matching code', async () => {
    const other = await book(showId, ['D4'], '9000000002');
    await book(showId, ['D5'], '9876543210');
    await expect(bookingHistory('9876543210', other.code)).rejects.toBeInstanceOf(AppError);
  });
});
