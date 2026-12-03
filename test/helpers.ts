/** Shared helpers for integration tests. */
import { sql } from '../lib/db/client';

/** Clears every booking and hold, leaving the hall and shows intact. */
export async function clearBookings(): Promise<void> {
  await sql`DELETE FROM seat_holds`;
  await sql`DELETE FROM booking_seats`;
  await sql`DELETE FROM bookings`;
}

export async function firstShowId(): Promise<string> {
  const [row] = await sql<{ id: string }[]>`SELECT id FROM shows ORDER BY starts_at LIMIT 1`;
  return row.id;
}

export async function secondShowId(): Promise<string> {
  const [row] = await sql<{ id: string }[]>`SELECT id FROM shows ORDER BY starts_at OFFSET 1 LIMIT 1`;
  return row.id;
}

/** Seat IDs by label, e.g. seatIds(['F8', 'F9']). */
export async function seatIds(labels: string[]): Promise<string[]> {
  const rows = await sql<{ id: string; label: string }[]>`
    SELECT id, row_label || seat_number AS label FROM seats
    WHERE row_label || seat_number = ANY(${labels})
  `;
  const byLabel = new Map(rows.map((r) => [r.label, r.id]));
  return labels.map((l) => {
    const id = byLabel.get(l);
    if (!id) throw new Error(`No seat ${l}`);
    return id;
  });
}

export async function activeRowsFor(showId: string, seatIdList: string[]): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM booking_seats
    WHERE show_id = ${showId} AND seat_id = ANY(${seatIdList}) AND status = 'active'
  `;
  return row.n;
}
