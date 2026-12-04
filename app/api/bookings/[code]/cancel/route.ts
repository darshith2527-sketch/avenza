import { NextResponse } from 'next/server';
import { handle } from '@/lib/http';
import { cancelBooking } from '@/lib/services/bookingService';
import { isAdmin } from '@/lib/admin/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/bookings/:code/cancel — organizers only (admin cookie). A booking
 * code is printed on the ticket, so it must not be enough to cancel on its own.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: { code: 'VALIDATION_FAILED', message: 'Only organizers can cancel bookings.' } }, { status: 403 });
  }
  const { code } = await params;
  return handle(() => cancelBooking(code));
}
