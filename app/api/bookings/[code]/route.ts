import { handle } from '@/lib/http';
import { getBooking } from '@/lib/services/bookingService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/bookings/:code */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return handle(async () => ({ booking: await getBooking(code) }));
}
