/**
 * "Screen 3" — the hall behind the 3D movie experience at /movies.
 *
 * Same shape as the 3D model: 8 rows (A–H) x 14 seats, aisles after seats 3
 * and 11, recliners in the back two rows. Created once, never dropped, and
 * topped up with upcoming "Night Signal" shows so the demo is always bookable.
 * Safe to call concurrently: both inserts are ON CONFLICT DO NOTHING.
 */
import type postgres from 'postgres';
import { upcomingSlots } from './upcomingShows';

export const CINEMA_HALL = 'Screen 3';
export const CINEMA_TITLE = 'Night Signal';
const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const PER_ROW = 14;
const AISLE_AFTER_POSITIONS = [2, 10]; // 0-based → after seats 3 and 11
const BASE_PRICE = 25000; // paise; recliners ×1.8 on the server

type Sql = postgres.Sql | postgres.TransactionSql;

export async function ensureCinemaHall(sql: Sql): Promise<string> {
  let [hall] = await sql<{ id: string }[]>`SELECT id FROM halls WHERE name = ${CINEMA_HALL}`;
  if (!hall) {
    [hall] = await sql<{ id: string }[]>`
      INSERT INTO halls (name, screen_label, row_count, seats_per_row)
      VALUES (${CINEMA_HALL}, 'SCREEN', ${ROWS.length}, ${PER_ROW})
      RETURNING id`;
    const seats = ROWS.flatMap((row, r) =>
      Array.from({ length: PER_ROW }, (_, p) => ({
        hall_id: hall.id,
        row_label: row,
        row_index: r,
        seat_number: p + 1,
        position_index: p,
        category: r >= ROWS.length - 2 ? 'recliner' : 'standard',
        is_blocked: false,
        is_accessible: false,
        aisle_after: AISLE_AFTER_POSITIONS.includes(p),
      })),
    );
    await sql`INSERT INTO seats ${sql(seats)}`;
  }

  const shows = upcomingSlots().map((slot) => ({
    hall_id: hall.id,
    title: CINEMA_TITLE,
    starts_at: slot,
    base_price_paise: BASE_PRICE,
    is_active: true,
  }));
  await sql`INSERT INTO shows ${sql(shows)} ON CONFLICT (hall_id, starts_at) DO NOTHING`;
  return hall.id;
}

/** The next bookable cinema show. */
export async function nextCinemaShow(sql: Sql) {
  const hallId = await ensureCinemaHall(sql);
  const [show] = await sql<{ id: string; starts_at: Date }[]>`
    SELECT id, starts_at FROM shows
    WHERE hall_id = ${hallId} AND is_active AND starts_at > now()
    ORDER BY starts_at LIMIT 1`;
  return show ? { id: show.id, startsAt: show.starts_at.toISOString() } : null;
}

/** All bookable cinema shows, soonest first. */
export async function cinemaShows(sql: Sql) {
  const hallId = await ensureCinemaHall(sql);
  const rows = await sql<{ id: string; starts_at: Date; title: string }[]>`
    SELECT id, starts_at, title FROM shows
    WHERE hall_id = ${hallId} AND is_active AND starts_at > now()
    ORDER BY starts_at LIMIT 8`;
  return rows.map((r) => ({ id: r.id, title: r.title, startsAt: r.starts_at.toISOString() }));
}
