import postgres from 'postgres';

/**
 * One connection pool for the process.
 *
 * In development Next.js hot-reloads modules, which would otherwise open a new
 * pool on every edit until Postgres refuses connections. Stashing the pool on
 * globalThis keeps exactly one alive across reloads.
 */
const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

function connectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.');
  }
  return url;
}

export const sql =
  globalForDb.sql ??
  postgres(connectionString(), {
    // Serverless functions each hold their own pool; keep them small so many
    // concurrent invocations don't exhaust the database's connection limit.
    max: process.env.VERCEL ? 3 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
    // Neon's pooled endpoint (PgBouncer, transaction mode) cannot keep
    // prepared statements between transactions.
    prepare: !/-pooler\./.test(process.env.DATABASE_URL ?? ''),
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.sql = sql;
}

/** Postgres raises this SQLSTATE on a unique index violation. */
export const UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === UNIQUE_VIOLATION;
}

/** The name of the index that enforces one active booking per seat. */
export const SEAT_CONFLICT_INDEX = 'one_active_booking_per_seat';

/**
 * True when the failure is specifically a double-booking collision, as opposed
 * to some other unique violation (an idempotency key replay, say). Checking the
 * constraint name rather than just the SQLSTATE keeps those two cases apart —
 * one is a conflict to report, the other is a replay to resolve.
 */
export function isSeatConflict(err: unknown): boolean {
  if (!isUniqueViolation(err)) return false;
  const constraint = (err as { constraint_name?: string }).constraint_name;
  return constraint === SEAT_CONFLICT_INDEX;
}
