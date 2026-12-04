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
- Holds: `lib/services/holdService.ts` with `POST`/`DELETE /api/holds` (5-minute TTL; the
  owner is the `x-session-id` header, one per browser tab). An upsert takes over
  only expired rows. Tested with a 20-way race.
- The organizer dashboard is `/admin`, gated by the `ADMIN_KEY` env var. It has a hall
  (seat-map) builder, show creation, one-time ticket check-in (`bookings.checked_in_at`)
  and cancel. Tickets live at `/ticket/:code`. `/tickets` shows history (phone plus any
  one code). `/movies?show=` has a showtime picker. Bookings and holds are rate-limited
  (`lib/rateLimit.ts`), and `/api/health` is there for monitors.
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
1. Payments: a `pending_payment` booking status, Razorpay test mode (order, then
   checkout, then server-side signature verification and a webhook), taxes and
   convenience fees computed on the server, and seats released on failure or
   expiry. Write tests for payment failure. Keys come from env vars
   `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. SMS is built (`lib/notify/sms.ts`, Twilio REST, sent with `after()` and never blocking). Email confirmation is still to do.
3. Optional: phone OTP accounts, push real-time updates, an alerting service.

**Local setup:** `cp .env.example .env.local` and set `DATABASE_URL`. Then run
`npm i`, `npm run db:migrate && npm run db:seed` (local only), `npm run dev`
and `npm test`.

---
