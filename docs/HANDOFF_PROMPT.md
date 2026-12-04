# Handoff prompt for a new Claude session

Paste everything between the lines into a new Claude session. If you have the
six "AVENNZA — Booking Engine Checklist" screenshots, attach them too. Their full
text is already copied into `docs/AVENNZA_MASTER_CHECKLIST.md`, so the new
session gets the same knowledge even without them.

---

You are continuing work on **Avenza** (also spelled Avennza in the brief), a
seat-booking engine for cinemas, theatres and events. Repo:
`github.com/srihithagolla31-sketch/seatsure`. Live at
https://avenza-seats.vercel.app, with `/movies` (3D cinema, real booking) and
`/arena` (3D arena, frontend only). First read `README.md`, `DEPLOY.md` and
`docs/AVENNZA_MASTER_CHECKLIST.md`. The checklist is the source of truth for
what's done.

**Stack:** Next.js 15 App Router + TypeScript, Tailwind 3, postgres.js against
Neon Postgres on Vercel, Zod, Three.js 0.170, Vitest (73 tests, which need a local
Postgres `avenza_test`) and Playwright.

**How the engine works. Do not weaken any of these:**
- Seat status is **derived, never stored**. `lib/services/availability.ts`
  computes it with left joins against active `booking_seats` and live
  `seat_holds`. Precedence: blocked > booked > held > available.
- The double-booking guarantee is a **database constraint**: the partial unique
  index `one_active_booking_per_seat ON booking_seats(show_id, seat_id) WHERE status='active'`.
  `lib/services/bookingService.ts#createBooking` runs one transaction. It
  inserts seat IDs in sorted order (to avoid deadlocks), prices seats on the
  server in paise (the client never sends prices), and takes a unique
  idempotency key. A race ends with one 201 and the rest 409; this was
  verified with 10 concurrent requests.
- The `seat_holds` table exists (unique on show and seat, with `expires_at`)
  but there is **no hold service or API yet**. That is the next task.
- Allocation lives in `lib/allocation/`: a sliding window per row with a scorer
  (row, centre, aisle tie-break), category as a filter, and row diversity.
- `lib/db/setup.ts` runs on every deploy via `vercel-build` and is
  non-destructive. It seeds "Hall 1" (10×20) and "Screen 3" (8×14, used by
  `/movies`, defined in `lib/db/cinemaHall.ts`), and keeps rolling future shows
  topped up. `drizzle/0000_init.sql` DROPS everything, so use it only for
  local and test databases.
- `/movies` (`components/cinema/*`) loads live seats from
  `/api/shows/:id/seats` (polled every 5 s) and books through `POST /api/bookings`
  with a name and phone. It shows a real, scannable QR code of the booking code.

**Owner's rules (non-negotiable):**
- Do not rebuild, replace or simplify the existing frontend and 3D scenes.
  Change them only to connect the backend, fix bugs or finish features.
- Never hardcode secrets, and keep `.env*` out of git.
- Never fake a payment, and never mark a booking paid without verified gateway
  confirmation. Use a sandbox (Razorpay test mode) and ask the owner for the keys.
- Never rely on frontend validation alone. Validate every input with Zod.
- Leave no fake buttons. Never claim something works without testing it.
- Update `docs/AVENNZA_MASTER_CHECKLIST.md` after each verified milestone.
- Work phase by phase without asking whether to continue. Ask only about real
  blockers.

**Next tasks, in order:**
1. Hold service and `POST`/`DELETE /api/holds` with a 5-minute TTL, using an ON
   CONFLICT upsert that only takes over expired holds. Test it with 20 parallel
   sessions on one seat (exactly 1 should win) and with lock expiry.
2. Payment-gated bookings: add a `pending_payment` status, Razorpay sandbox, and
   signature verification. Abandoned or failed payments must release seats.
3. Customer auth (phone OTP or email) and booking history.
4. Organizer/admin: an event, venue and layout editor, plus show and price
   management.
5. Tickets: signed QR payloads, a validation endpoint and confirmation email.
6. Taxes and fees, logging and monitoring, customer docs, and connecting
   `/arena` to real data.

**Local setup:** `cp .env.example .env.local` and set `DATABASE_URL`. Then run
`npm i`, `npm run db:migrate && npm run db:seed` (local only), `npm run dev`
and `npm test`.

---
