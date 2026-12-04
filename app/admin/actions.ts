'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { sql } from '@/lib/db/client';
import { cancelBooking } from '@/lib/services/bookingService';
import { ADMIN_COOKIE, cookieValue, isAdmin, keyMatches } from '@/lib/admin/auth';

async function guard() {
  if (!(await isAdmin())) redirect('/admin');
}

export async function login(form: FormData) {
  if (!keyMatches(String(form.get('key') ?? ''))) redirect('/admin?error=1');
  (await cookies()).set(ADMIN_COOKIE, cookieValue(), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 60 * 60 * 8,
  });
  redirect('/admin');
}

export async function logout() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect('/admin');
}

const showSchema = z.object({
  hallId: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  startsAt: z.string().min(1), // datetime-local, interpreted as IST
  priceRupees: z.coerce.number().int().min(1).max(100000),
});

export async function createShow(form: FormData) {
  await guard();
  const input = showSchema.safeParse(Object.fromEntries(form));
  if (!input.success) redirect('/admin?msg=Check+the+show+details');
  const startsAt = new Date(`${input.data.startsAt}:00+05:30`);
  if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < Date.now()) redirect('/admin?msg=Pick+a+future+time');
  const inserted = await sql`
    INSERT INTO shows (hall_id, title, starts_at, base_price_paise, is_active)
    VALUES (${input.data.hallId}, ${input.data.title}, ${startsAt}, ${input.data.priceRupees * 100}, true)
    ON CONFLICT (hall_id, starts_at) DO NOTHING RETURNING id`;
  revalidatePath('/admin');
  redirect(`/admin?msg=${inserted.length ? 'Show+created' : 'That+hall+already+has+a+show+at+that+time'}`);
}

export async function toggleShow(form: FormData) {
  await guard();
  const id = z.string().uuid().parse(form.get('showId'));
  await sql`UPDATE shows SET is_active = NOT is_active WHERE id = ${id}`;
  revalidatePath('/admin');
}

export async function adminCancel(form: FormData) {
  await guard();
  await cancelBooking(String(form.get('code') ?? ''));
  revalidatePath('/admin');
}
