import { rateLimit } from '@/lib/rateLimit';
import { handle, readJson, sessionIdOf } from '@/lib/http';
import { holdSeats, releaseHolds } from '@/lib/services/holdService';
import { AppError } from '@/lib/validation/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/holds {showId, seatIds} + x-session-id → replaces this session's holds (5 min). */
export function POST(request: Request) {
  const limited = rateLimit(request, 'hold', 60);
  if (limited) return limited;
  return handle(async () => {
    const body = await readJson(request);
    return holdSeats(typeof body === 'object' && body ? { ...body, sessionId: sessionIdOf(request) } : body);
  });
}

/** DELETE /api/holds?showId=… + x-session-id → releases this session's holds. */
export function DELETE(request: Request) {
  return handle(async () => {
    const showId = new URL(request.url).searchParams.get('showId') ?? '';
    const sessionId = sessionIdOf(request);
    if (!sessionId) throw new AppError('VALIDATION_FAILED', 'Missing session.');
    await releaseHolds(showId, sessionId);
    return { released: true };
  });
}
