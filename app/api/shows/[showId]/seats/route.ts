import { handle, sessionIdOf } from '@/lib/http';
import { getAvailability } from '@/lib/services/availability';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/shows/:showId/seats — every seat with its status derived right now. */
export async function GET(request: Request, { params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;
  return handle(() => getAvailability(showId, sessionIdOf(request)));
}
