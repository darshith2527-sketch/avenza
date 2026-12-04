/**
 * Keeps the demo bookable forever by topping up future shows.
 *
 * Shows sit on fixed 3-hour slots (00:00, 03:00, 06:00 … UTC). Each slot's
 * title and price are derived from its timestamp alone, so two requests topping
 * up at the same moment insert IDENTICAL rows — and the existing unique index
 * on (hall_id, starts_at) lets exactly one of them land. The same pattern that
 * prevents double booking prevents double shows.
 */
import type postgres from 'postgres';

const SLOT_MS = 3 * 3_600_000;
const MIN_LEAD_MS = 60 * 60_000; // never create a show starting within the hour
export const UPCOMING_SHOWS = 4;

const PROGRAMME = [
  { title: 'Interstellar', price: 25000 },
  { title: 'Spirited Away', price: 20000 },
  { title: 'Dune: Part Two', price: 30000 },
  { title: 'Interstellar', price: 25000 },
  { title: 'Oppenheimer', price: 28000 },
];

export function upcomingSlots(now = Date.now(), count = UPCOMING_SHOWS): Date[] {
  const first = Math.ceil((now + MIN_LEAD_MS) / SLOT_MS) * SLOT_MS;
  return Array.from({ length: count }, (_, i) => new Date(first + i * SLOT_MS));
}

function programmeFor(slot: Date) {
  return PROGRAMME[Math.floor(slot.getTime() / SLOT_MS) % PROGRAMME.length];
}

/** Ensures at least UPCOMING_SHOWS future shows exist. Safe to call concurrently. */
export async function ensureUpcomingShows(sql: postgres.Sql | postgres.TransactionSql): Promise<number> {
  const [hall] = await sql<{ id: string }[]>`SELECT id FROM halls WHERE name = 'Hall 1'`;
  if (!hall) return 0;

  const rows = upcomingSlots().map((slot) => ({
    hall_id: hall.id,
    title: programmeFor(slot).title,
    starts_at: slot,
    base_price_paise: programmeFor(slot).price,
    is_active: true,
  }));

  const inserted = await sql`
    INSERT INTO shows ${sql(rows)}
    ON CONFLICT (hall_id, starts_at) DO NOTHING
    RETURNING id
  `;
  return inserted.length;
}
