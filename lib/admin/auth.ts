/**
 * Organizer access. One shared secret, ADMIN_KEY, set as an environment
 * variable (never in code). The browser keeps an httpOnly cookie holding an
 * HMAC of the key, so the key itself is never stored client-side.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE = 'avenza_admin';

export function adminConfigured(): boolean {
  return (process.env.ADMIN_KEY ?? '').length >= 12;
}

function token(key: string): string {
  return createHmac('sha256', key).update('avenza-admin-v1').digest('hex');
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function keyMatches(candidate: string): boolean {
  return adminConfigured() && same(token(candidate), token(process.env.ADMIN_KEY!));
}

export async function isAdmin(): Promise<boolean> {
  if (!adminConfigured()) return false;
  const c = (await cookies()).get(ADMIN_COOKIE)?.value ?? '';
  return same(c, token(process.env.ADMIN_KEY!));
}

export function cookieValue(): string {
  return token(process.env.ADMIN_KEY!);
}
