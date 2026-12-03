import { handle, readJson, sessionIdOf } from '@/lib/http';
import { getAvailability } from '@/lib/services/availability';
import { findAdjacentGroups } from '@/lib/allocation/findAdjacentGroups';
import { parse, suggestSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/shows/:showId/suggest — group size in, ranked groups out.
 *
 * A POST that writes nothing and reserves nothing. A suggestion is advice with
 * a shelf life; only POST /api/bookings commits anything.
 */
export async function POST(request: Request, { params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;
  return handle(async () => {
    const { groupSize, preferCategory } = parse(suggestSchema, await readJson(request));
    const availability = await getAvailability(showId, sessionIdOf(request));
    return findAdjacentGroups(availability.rows, groupSize, { preferCategory });
  });
}
