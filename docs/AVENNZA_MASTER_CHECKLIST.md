# Avennza — Master Checklist

Legend: `[x]` verified · `[~]` partial · `[ ]` not started · `[!]` blocked
Last updated: 2026-12-04

## Product Foundation
- [~] Branding / logo / identity: the product is named "Avenza" in code; the brief spells it "Avennza" (owner to confirm). There is no logo yet.
- [~] Booking flow & user journeys: browse → pick seats → 3D view → book → ticket
- [~] Cinema / theatre / event use cases: cinema works end to end; the arena is frontend only
- [x] Frontend, backend & DB architecture (Next.js + Postgres, constraint-based booking)
- [x] GitHub repo & structure
- [x] Environment variables & secrets (`.env.example`; `.env*` git-ignored)

## Frontend and UI/UX
- [x] Landing page / show listing (`/`)
- [~] Event details & showtime selection: `/` lists every show; `/movies` books the next cinema show
- [x] Interactive seat map (2D grid + 3D hall at `/movies`; 2D at `/show/:id`)
- [x] Seat states: available, selected, held (by others) and booked
- [x] Seat categories & pricing (standard / premium / recliner, priced on the server)
- [x] Responsive mobile & desktop (Playwright mobile test)
- [x] Keyboard navigation & accessibility (roving tabindex, live regions, a11y tests)
- [x] Booking summary & checkout on both `/movies` (3D) and `/show/:id` (2D)
- [x] Loading, error & empty states on `/movies`

## Seat Map Engine
- [x] Dynamic layouts from the DB (rows, columns, aisles)
- [x] Seat categories
- [x] Click select / deselect, max 8
- [~] Real-time availability (5 s polling; no push)
- [x] Best adjacent-seat combination: "Find best seats" button on `/show/:id`
- [x] Group bookings (up to 8)
- [x] Unavailable seats can't be selected (UI) and can't be booked (DB)
- [~] Irregular layouts: blocked seats and aisles work; there is no custom shape editor

## Backend and APIs
- [x] Show, seat-map, suggest, hold (`/api/holds`) and booking APIs; cancel is organizer-only
- [ ] Event / venue APIs (only halls and shows exist)
- [x] Input validation (Zod) & consistent error handling
- [~] API security: Zod validation; admin-only cancel; no rate limiting yet

## Database and Data Models
- [x] Schema: halls, seats, shows, bookings, booking_seats, seat_holds
- [x] Persisted availability (derived) and booking confirmation records
- [ ] Users table and booking history per user

## Booking Logic and Concurrency
- [x] Prevent double booking: unique index, verified with 10 parallel requests → 1×201, 9×409
- [x] Atomic transaction, sorted inserts, idempotency key
- [x] Temporary seat locking: 5-minute holds, 20-way race test → exactly 1 winner
- [x] Lock expiry (lazy; tested), release when leaving checkout, countdown UI
- [ ] Confirm only after payment

## Payments and Transactions
- [!] Payment gateway: needs Razorpay **test** key ID and secret from the owner
- [x] Total price calculation (server side)
- [ ] Taxes / convenience fees
- [ ] Payment success / failure handling

## Tickets and Confirmations
- [x] Booking ID (`AV-XXXXXX`)
- [x] Digital ticket with a real, scannable QR code (`/movies`)
- [ ] Signed QR + validation / check-in endpoint
- [ ] Confirmation email / SMS (needs provider keys)
- [x] Ticket retrieval: `/ticket/:code` page with QR + `/tickets` lookup

## Authentication and Authorization
- [ ] Customer auth
- [~] Organizer access: `ADMIN_KEY` secret + httpOnly HMAC cookie (no per-user roles)

## Testing and Quality Assurance
- [x] Seat selection, adjacency algorithm, group booking (Vitest)
- [x] Simultaneous booking attempts (concurrency tests + live API race)
- [x] Keyboard, a11y, mobile (Playwright)
- [x] Full booking flow through the 3D UI (headless browser, 2026-12-04)
- [x] Expired locks (Vitest) · [ ] payment failures · [~] API security

## Security and Reliability
- [x] No secrets in code; server-side pricing; parameterised SQL
- [ ] Rate limiting, logging & monitoring

## Deployment and Infrastructure
- [x] Frontend + backend on Vercel; production DB on Neon; HTTPS (`avenza-seats.vercel.app`)
- [x] Production environment variables
- [ ] Custom domain
- [ ] Monitoring / alerting

## Admin / Organizer Management
- [x] Admin dashboard `/admin`: sales, revenue, bookings, cancel
- [~] Show + price management (create, hide/publish); no seat-layout editor yet

## Customer Documentation and Delivery
- [~] README + DEPLOY guide (developer docs)
- [ ] Customer user guide
- [~] Public demo live; a real customer can book on `/movies` without help (no payment yet)

## Definition of Done
1. [~] Organizer creates shows and prices (layout editor still missing)
2. [~] Customer discovers an event and selects a showtime
3. [x] Customer selects seats with an interactive map and adjacent recommendations
4. [x] Engine locks seats temporarily and prevents double booking
5. [!] Customer completes payment (blocked on sandbox keys)
6. [~] Customer receives and retrieves a QR ticket (no gate check-in yet)
