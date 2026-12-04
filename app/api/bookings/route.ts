import { rateLimit } from '@/lib/rateLimit';
import { handle, readJson, sessionIdOf } from '@/lib/http';
import { createBooking } from '@/lib/services/bookingService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/bookings — the only route that creates a booking.
 * 201 for a new booking; 200 when an idempotency key replays an earlier one.
 */
export function POST(request: Request) {
  const limited = rateLimit(request, 'book', 20);
  if (limited) return limited;
  return handle(
    async () => {
      const body = await readJson(request);
      const input =
        typeof body === 'object' && body !== null ? { ...body, sessionId: sessionIdOf(request) } : body;
      return createBooking(input);
    },
    (result) => (result.replayed ? 200 : 201),
  );
}
