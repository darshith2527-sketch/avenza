# Avennza — Master Checklist

Legend: `[x]` verified · `[~]` partial · `[ ]` not started · `[!]` blocked (needs owner input)
Last updated: 2026-12-04 · 85 Vitest tests and 13 Playwright tests passing · browser-tested end to end

## 1. Product foundation
- [~] Branding: the product is named "Avenza"; the brief spells it "Avennza" (owner to confirm); no logo file yet
- [x] Booking flow & user journeys (`docs/CUSTOMER_GUIDE.md`)
- [x] Cinema / theatre / event use cases: cinema (3D + 2D) and any hall shape via the hall builder; the arena is a 3D demo only
- [x] Frontend, backend & database architecture
- [x] GitHub repository & project structure
- [x] Environment variables & secrets (`.env.example`; `.env*` git-ignored; `ADMIN_KEY` secret)

## 2. UI/UX and frontend
- [x] Landing page / event listing (`/`)
- [x] Event details & showtime selection (showtime picker on `/movies`; show list on `/`)
- [x] Interactive seat map (3D `/movies`, 2D `/show/:id`)
- [x] Seat states: available, selected, held (by others), booked, blocked
- [x] Seat categories & pricing (standard ×1, premium ×1.4, recliner ×1.8; server-side)
- [x] Responsive mobile & desktop (Playwright mobile tests)
- [x] Keyboard navigation & accessibility (roving tabindex, live regions, axe a11y tests)
- [x] Booking summary & checkout page (both maps)
- [x] Loading, error & empty states

## 3. Seat-map engine
- [x] Dynamic seating layouts from the DB; organizers create new ones in `/admin`
- [x] Rows, columns, aisles, blocked seats, wheelchair seats
- [x] Seat categories
- [x] Clickable selection & deselection (max 8)
- [x] Real-time availability (5 s polling; held/booked seats grey out for others)
- [x] Best adjacent-seat combination ("Find best seats")
- [x] Group bookings (up to 8; best split suggested when no block fits)
- [x] Unavailable seats can't be selected (UI) or booked (DB)
- [x] Irregular layouts (aisles, blocked seats, mixed categories)

## 4. Backend and database
- [~] User authentication: organizers sign in with `ADMIN_KEY`; customers prove identity with phone + booking code (no OTP accounts; OTP needs an SMS provider)
- [x] Event and showtime APIs; organizers create shows
- [x] Seat-map APIs
- [x] Booking APIs (create, get, cancel [organizer only], holds)
- [x] Database schema & relationships
- [x] Store users' bookings & history (`/tickets`: phone + any code → full history)
- [x] Persist seat availability (derived from bookings + holds)
- [x] Booking confirmation records
- [x] Input validation & API security (Zod everywhere, rate limiting, admin-only cancel)
- [x] Proper error handling (one error shape, request IDs, no leaked SQL)

## 5. Critical booking logic — must get right
- [x] Prevent double booking (partial unique index)
- [x] Two users, same seat, same moment (10 concurrent → 1×201, 9×409; 20-way hold race → 1 winner)
- [x] Temporary seat locking (5-minute holds)
- [x] Lock expiration (lazy expiry; tested)
- [~] Confirm only after successful booking: confirmed on a successful transaction; **payment-gated confirmation comes with payments**
- [x] Release seats after abandoned bookings (hold released on back or expiry; cancel frees seats)
- [x] Database transactions / atomic operations
- [x] Concurrent booking requests (sorted inserts, idempotency keys)
- [x] Booking status stays consistent (status derived, never duplicated)

## 6. Payment and confirmation
- [!] Payment gateway: on hold by the owner's choice; needs Razorpay test keys
- [x] Total ticket price (server-side)
- [ ] Taxes / convenience fees — built together with payments, so the charged amount and the shown amount are the same code
- [ ] Payment success / failure handling — with payments
- [x] Booking ID (`AV-XXXXXX`)
- [x] Digital ticket with a real QR code (`/ticket/:code`)
- [~] Send booking confirmation: SMS via Twilio is built and tested with a mock (it never blocks or fails a booking). **Live once `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` are set in Vercel.** Email is not built
- [x] Booking history & ticket retrieval (`/tickets`, "Booked on this device")

## 7. Testing
- [x] Individual seat selection
- [x] Adjacent-seat algorithm
- [x] Group booking
- [x] Simultaneous booking attempts
- [x] Expired seat locks
- [ ] Payment failures — with payments
- [x] Mobile responsiveness
- [x] Keyboard accessibility (+ axe WCAG 2.2 AA)
- [x] API security (validation, 403 on public cancel, 429 rate limit, wrong admin key rejected)
- [x] Database consistency (constraint tests with the pre-check off)
- [x] Complete booking flow (headless browser: 3D, 2D, ticket, history, check-in)

## 8. Deployment and customer delivery
- [x] Deploy frontend (Vercel)
- [x] Deploy backend (Vercel serverless)
- [x] Production database (Neon; non-destructive setup on every deploy)
- [~] Domain & HTTPS: HTTPS on `avenza-seats.vercel.app`; custom domain is the owner's choice
- [x] Production environment variables (`DATABASE_URL`; add `ADMIN_KEY`)
- [~] Logging & monitoring: request-ID error logs (Vercel logs) and `/api/health` for an uptime monitor; no alerting service connected yet
- [ ] Test production booking flow — run once after this deploy (steps in `docs/CUSTOMER_GUIDE.md`)
- [x] Admin dashboard (`/admin`)
- [x] Event / show / seat-map management (create hall, create, hide or publish show, check-in, cancel)
- [x] Customer documentation (`docs/CUSTOMER_GUIDE.md`)
- [x] Public demo live
- [~] A real customer can complete a booking: yes, without payment

## Definition of done
1. [x] Organizer creates an event: venue/hall layout, showtimes, prices
2. [x] Customer discovers an event and selects a showtime
3. [x] Customer selects seats: interactive map + adjacent recommendations
4. [x] Engine temporarily locks seats and prevents double booking
5. [!] Customer completes payment → **next step (Razorpay)**
6. [x] Customer receives, retrieves and uses a digital ticket (QR + one-time check-in)
