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

const ROW_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split(''); // no I or O

const hallSchema = z.object({
  name: z.string().trim().min(1).max(60),
  rows: z.coerce.number().int().min(1).max(24),
  perRow: z.coerce.number().int().min(1).max(40),
  aisles: z.string().trim().max(60).default(''), // e.g. "4, 14" = aisle after seats 4 and 14
  premiumFrom: z.coerce.number().int().min(0).max(24).default(0), // 1-based row; 0 = none
  reclinerFrom: z.coerce.number().int().min(0).max(24).default(0),
  blocked: z.string().trim().max(400).default(''), // e.g. "A1, C2"
  accessible: z.string().trim().max(400).default(''),
});

const labels = (s: string) => new Set(s.split(/[\s,]+/).filter(Boolean).map((x) => x.toUpperCase()));

/** Organizer seat-map builder: rows × seats, aisles, categories, blocked and wheelchair seats. */
export async function createHall(form: FormData) {
  await guard();
  const r = hallSchema.safeParse(Object.fromEntries(form));
  if (!r.success) redirect('/admin?msg=Check+the+hall+details');
  const h = r.data;
  const aisleAfter = new Set(
    h.aisles.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n < h.perRow),
  );
  const blocked = labels(h.blocked);
  const accessible = labels(h.accessible);
  const [exists] = await sql`SELECT 1 FROM halls WHERE name = ${h.name}`;
  if (exists) redirect('/admin?msg=A+hall+with+that+name+already+exists');

  await sql.begin(async (tx) => {
    const [hall] = await tx<{ id: string }[]>`
      INSERT INTO halls (name, screen_label, row_count, seats_per_row)
      VALUES (${h.name}, 'SCREEN', ${h.rows}, ${h.perRow}) RETURNING id`;
    const seats = Array.from({ length: h.rows }, (_, ri) =>
      Array.from({ length: h.perRow }, (_, p) => {
        const label = `${ROW_LETTERS[ri]}${p + 1}`;
        const rowNo = ri + 1;
        const category =
          h.reclinerFrom && rowNo >= h.reclinerFrom ? 'recliner' : h.premiumFrom && rowNo >= h.premiumFrom ? 'premium' : 'standard';
        return {
          hall_id: hall.id,
          row_label: ROW_LETTERS[ri],
          row_index: ri,
          seat_number: p + 1,
          position_index: p,
          category,
          is_blocked: blocked.has(label),
          is_accessible: accessible.has(label),
          aisle_after: aisleAfter.has(p + 1),
        };
      }),
    ).flat();
    await tx`INSERT INTO seats ${tx(seats)}`;
  });
  revalidatePath('/admin');
  redirect(`/admin?msg=Hall+${encodeURIComponent(h.name)}+created+with+${h.rows * h.perRow}+seats`);
}

/** Door check-in: a ticket is valid exactly once. */
export async function checkIn(form: FormData) {
  await guard();
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const [b] = await sql<{ status: string; checked_in_at: Date | null; title: string; seats: string; starts_at: Date }[]>`
    SELECT b.status, b.checked_in_at, s.title, s.starts_at,
      (SELECT string_agg(st.row_label || st.seat_number, ', ') FROM booking_seats bs JOIN seats st ON st.id = bs.seat_id WHERE bs.booking_id = b.id) AS seats
    FROM bookings b JOIN shows s ON s.id = b.show_id WHERE b.code = ${code}`;
  let msg: string;
  if (!b) msg = `${code}: NOT VALID — no such booking`;
  else if (b.status !== 'active') msg = `${code}: NOT VALID — booking was cancelled`;
  else if (b.checked_in_at) msg = `${code}: ALREADY USED at ${b.checked_in_at.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}`;
  else {
    const [ok] = await sql`UPDATE bookings SET checked_in_at = now() WHERE code = ${code} AND checked_in_at IS NULL RETURNING 1`;
    msg = ok ? `${code}: ADMIT — ${b.title}, seats ${b.seats}` : `${code}: ALREADY USED`;
  }
  revalidatePath('/admin');
  redirect(`/admin?msg=${encodeURIComponent(msg)}`);
}
