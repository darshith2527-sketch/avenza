import { NextResponse } from 'next/server';
import { handle } from '@/lib/http';
import { sql } from '@/lib/db/client';
import { seedDatabase } from '@/lib/db/seedData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/dev/reset — wipes bookings and re-seeds, for re-running the demo.
 *
 * Answers 404 unless ENABLE_DEV_ROUTES is exactly "true", so a public demo URL
 * cannot be wiped mid-presentation by anyone who guesses the route.
 */
export function POST() {
  if (process.env.ENABLE_DEV_ROUTES !== 'true') {
    return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Not found.' } }, { status: 404 });
  }
  return handle(async () => ({ reset: true, ...(await seedDatabase(sql)) }));
}
