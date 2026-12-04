import { NextResponse } from 'next/server';
import { sql } from '@/lib/db/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/health — for uptime monitors. 200 when the database answers. */
export async function GET() {
  const started = Date.now();
  try {
    await sql`SELECT 1`;
    return NextResponse.json({ ok: true, db: 'up', latencyMs: Date.now() - started, time: new Date().toISOString() });
  } catch (err) {
    console.error('[health] database check failed', err);
    return NextResponse.json({ ok: false, db: 'down' }, { status: 503 });
  }
}
