/**
 * Small fixed-window rate limiter, per client IP and route.
 *
 * In-memory, so on Vercel each warm instance counts separately: it blunts
 * scripted abuse and accidental floods, it is not a global quota. Correctness
 * never depends on it — the database constraints do that.
 */
import { NextResponse } from 'next/server';

const hits = new Map<string, { n: number; reset: number }>();

export function clientIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}

/** Returns a 429 response when over the limit, otherwise null. */
export function rateLimit(request: Request, bucket: string, limit: number, windowMs = 60_000): NextResponse | null {
  const key = `${bucket}:${clientIp(request)}`;
  const now = Date.now();
  const e = hits.get(key);
  if (!e || e.reset <= now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    return null;
  }
  if (++e.n <= limit) return null;
  return NextResponse.json(
    { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute and try again.' } },
    { status: 429, headers: { 'retry-after': String(Math.ceil((e.reset - now) / 1000)) } },
  );
}
