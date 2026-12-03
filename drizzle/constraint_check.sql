-- Phase 2 checkpoint.
--
-- Proves, at the SQL level with no application code involved, that:
--   1. a second ACTIVE booking row for the same (show, seat) is refused;
--   2. cancelling the first one releases the seat, because the index is partial.
--
-- Run:  psql "$DATABASE_URL" -f drizzle/constraint_check.sql

\set ON_ERROR_STOP off
\pset pager off

-- Pick one show and one seat to fight over.
CREATE TEMP VIEW target AS
  SELECT s.id AS show_id, st.id AS seat_id, st.row_label || st.seat_number AS label
  FROM shows s
  JOIN seats st ON st.hall_id = s.hall_id
  WHERE st.row_label = 'F' AND st.seat_number = 8
  ORDER BY s.starts_at
  LIMIT 1;

\echo ''
\echo '=== Setting up two bookings for the same seat ==='

INSERT INTO bookings (code, show_id, customer_name, customer_phone, total_paise, idempotency_key)
SELECT 'SS-TEST01', show_id, 'Alice', '9000000001', 35000, gen_random_uuid() FROM target;

INSERT INTO bookings (code, show_id, customer_name, customer_phone, total_paise, idempotency_key)
SELECT 'SS-TEST02', show_id, 'Bob', '9000000002', 35000, gen_random_uuid() FROM target;

\echo ''
\echo '=== 1. Alice books seat F8 — expect success ==='

INSERT INTO booking_seats (booking_id, show_id, seat_id, price_paise, status)
SELECT b.id, t.show_id, t.seat_id, 35000, 'active'
FROM target t, bookings b WHERE b.code = 'SS-TEST01';

\echo ''
\echo '=== 2. Bob books the SAME seat F8 — expect UNIQUE VIOLATION ==='

INSERT INTO booking_seats (booking_id, show_id, seat_id, price_paise, status)
SELECT b.id, t.show_id, t.seat_id, 35000, 'active'
FROM target t, bookings b WHERE b.code = 'SS-TEST02';

\echo ''
\echo '=== 3. Active rows for that seat — expect exactly 1 ==='

SELECT count(*) AS active_rows_for_seat
FROM booking_seats bs, target t
WHERE bs.show_id = t.show_id AND bs.seat_id = t.seat_id AND bs.status = 'active';

\echo ''
\echo '=== 4. Alice cancels — the partial index releases the seat ==='

UPDATE booking_seats bs SET status = 'cancelled'
FROM target t, bookings b
WHERE bs.booking_id = b.id AND b.code = 'SS-TEST01'
  AND bs.show_id = t.show_id AND bs.seat_id = t.seat_id;

UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE code = 'SS-TEST01';

\echo ''
\echo '=== 5. Bob retries the same seat — expect success now ==='

INSERT INTO booking_seats (booking_id, show_id, seat_id, price_paise, status)
SELECT b.id, t.show_id, t.seat_id, 35000, 'active'
FROM target t, bookings b WHERE b.code = 'SS-TEST02';

\echo ''
\echo '=== 6. Final state — expect 1 active, 1 cancelled, history preserved ==='

SELECT bs.status, count(*) AS rows
FROM booking_seats bs, target t
WHERE bs.show_id = t.show_id AND bs.seat_id = t.seat_id
GROUP BY bs.status ORDER BY bs.status;

\echo ''
\echo '=== Cleanup ==='

DELETE FROM bookings WHERE code IN ('SS-TEST01', 'SS-TEST02');

SELECT count(*) AS leftover_test_rows FROM bookings WHERE code LIKE 'SS-TEST%';
