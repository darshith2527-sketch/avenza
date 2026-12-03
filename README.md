# SeatSure

Seat map booking engine. Group-adjacent seat allocation with database-enforced
double-booking prevention.

Built against the engineering blueprint. The backend (Phases 1–6), the API, and the accessible seat map (Phase 7) are complete: 70 unit/integration tests and 13 browser tests.

## The one idea

**Selecting a seat is a client-side intention. Booking a seat is a server-side fact.**

A seat can be highlighted on three screens at once. Only one `INSERT` survives,
and that is decided by a partial unique index in Postgres — not by application
logic, which can have bugs.

```sql
CREATE UNIQUE INDEX one_active_booking_per_seat
    ON booking_seats (show_id, seat_id)
    WHERE status = 'active';
```

Because the index is *partial*, a cancelled booking drops out of it and the seat
becomes bookable again. That is why cancellation is a status change, never a
`DELETE`: history is preserved and the seat is freed by the same single write.

## Deploy

See **[DEPLOY.md](DEPLOY.md)**: GitHub → Vercel → Neon, about 10 minutes.
Each deploy runs a non-destructive database setup, so bookings survive
redeploys, and shows roll forward automatically so the demo never expires.

## Setup

```bash
npm install
cp .env.example .env.local     # fill in DATABASE_URL
npm run db:migrate             # applies drizzle/0000_init.sql
npm run db:seed                # hall, 200 seats, 4 shows
npm test                       # 73 tests: algorithm, services, concurrency, navigation
npm run dev                    # http://localhost:3000
npm run test:e2e               # 13 browser tests incl. keyboard-only and axe-core
```

If Playwright can't download its own browser, point it at an installed Chrome:
`PLAYWRIGHT_CHROME_PATH=/path/to/chrome npm run test:e2e`.

## Proving the constraint

```bash
psql "$DATABASE_URL" -f drizzle/constraint_check.sql
```

Runs six steps with no application code involved: Alice books F8, Bob is refused
by the index, the seat shows exactly one active row, Alice cancels, Bob's retry
now succeeds, and the final state is 1 active + 1 cancelled with history intact.

## Architecture

| Layer | Owns | Does not own |
| --- | --- | --- |
| Browser | Rendering, focus, selection | Whether a seat is available |
| API routes | Request shape, error mapping | Business logic, SQL |
| Services | Availability derivation, allocation, the booking transaction | Uniqueness — it attempts the write and handles refusal |
| PostgreSQL | All persistent state, and the final word | Nothing is delegated upward |

Availability is **derived, never stored**. There is no `status` column on
`seats`; a seat's status for a show is a left join against active bookings and
live holds. This removes the class of bug where a booking succeeds but a status
flag fails to update.

## The allocation algorithm

Two stages, deliberately separate (`lib/allocation/`):

1. **Sliding window** — one pass per row, O(n), collecting every run of exactly
   k adjacent available seats. Booked, held, blocked seats and aisles all reset
   the run.
2. **Scorer** — ranks candidates on row preference (weight 100), horizontal
   centrality (30) and aisle access (-1, a tie-breaker). Category preference is
   a *filter* applied before scoring, not a weight. Suggestions are spread one
   per row, then ordered by score.
3. **Explanation** — each suggestion carries `reasons`, read off the same score
   breakdown the ranking used, so the explanation cannot contradict the order:
   *"all 4 together in row G, in the best-view row, centred in the row"*.

The engine imports nothing — no database, no React — which is why 24 tests cover
it in milliseconds.

### Why category is a filter

It was originally specified as a 50-point penalty. The test `ALG-08` failed and
showed why that could never work: the row term is weighted 100, so a one-row
difference always outweighed it and an explicit "premium" request silently
returned standard seats. Narrowing to matching windows before scoring fixes it,
with a graceful fallback and an honest message when nothing matches.

## Proving concurrency

`lib/services/__tests__/concurrency.test.ts` fires real parallel requests at
real Postgres: two requests for one seat, a partial overlap, 20 requests for the
same 4 seats, a double-click with one idempotency key, and opposite seat orders
that would deadlock without sorted inserts.

Every scenario runs twice — once as shipped, and once with the fast-path
availability check **switched off**, so the partial unique index is the only
defence. Both pass, and in the second run every rejection is tagged
`detectedBy: 'index'`. That is the proof that the pre-check is an optimisation
and the index is the guarantee.

Tests use their own database (`seatsure_test`), created and seeded
automatically, so `npm test` never touches dev or demo data.

## Keyboard

The seat map is one tab stop. Inside it: arrow keys move, Home/End go to the
row ends, Ctrl+Home/End to the ends of the hall, Enter or Space selects, Escape
clears. Blocked seats are skipped; booked seats can be reached so their state
can be heard. Every seat is announced as "Row F seat 8, Premium, 350 rupees,
available" — identity first, state last.

## Layout

```
app/           routes and API endpoints
components/    seat map, booking controls, UI primitives
lib/
  allocation/  the algorithm — pure, no I/O, 17 tests
  services/    availability, booking (the only writer), holds
  validation/  Zod schemas and the error contract
  db/          schema client and seed
types/         the contract shared by client and server
drizzle/       migration SQL + the constraint proof
test/          test-database setup and helpers
e2e/           Playwright specs
```

## Status

| Phase | State |
| --- | --- |
| 1 Foundation | Done |
| 2 Schema, constraint, seed | Done — constraint proven in raw SQL |
| 3 Availability service | Done — 10 integration tests |
| 4 Allocation + explanations | Done — 24 unit tests |
| 5 Booking service | Done — 16 integration tests |
| 6 Concurrency proof | Done — 10 race tests, stable over 15 runs |
| API routes | Done — 6 routes + env-gated reset, checked over live HTTP |
| 7 Seat map | Done — 13 browser tests, zero axe violations |
| 8 Booking integration | Next |
| 9–12 Mobile polish, edge cases, UI, deploy | Not started |
