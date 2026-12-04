import { after } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import { sendBookingSms } from '@/lib/notify/sms';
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
      const result = await createBooking(input);
      // Text the ticket after the response is sent. A new booking only, never
      // a replayed one, so a double-click can't send two messages.
      if (!result.replayed) {
        const phone = (body as { customerPhone?: string }).customerPhone ?? '';
        const appUrl = process.env.APP_URL || new URL(request.url).origin;
        after(() => sendBookingSms(result.booking, phone, appUrl).then(() => undefined));
      }
      return result;
    },
    (result) => (result.replayed ? 200 : 201),
  );
}
