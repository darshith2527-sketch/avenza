import { handle } from '@/lib/http';
import { cancelBooking } from '@/lib/services/bookingService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/bookings/:code/cancel — idempotent; cancelling twice is harmless. */
export async function POST(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return handle(() => cancelBooking(code));
}
