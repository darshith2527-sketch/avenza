import { handle } from '@/lib/http';
import { listShows } from '@/lib/services/availability';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/shows — every active show with a live seats-remaining count. */
export function GET() {
  return handle(async () => ({ shows: await listShows() }));
}
