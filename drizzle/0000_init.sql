-- Avenza — initial schema
--
-- The design rule that shapes this file: seat availability is DERIVED, never stored.
-- There is no status column on `seats`. A seat's status for a show is computed by
-- left-joining active bookings and live holds. This removes the entire class of bug
-- where a booking succeeds but a status flag fails to update.
--
-- The one line that prevents double booking is the partial unique index at the
-- bottom of this file. Everything else is bookkeeping.

BEGIN;

DROP TABLE IF EXISTS seat_holds CASCADE;
DROP TABLE IF EXISTS booking_seats CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS shows CASCADE;
DROP TABLE IF EXISTS seats CASCADE;
DROP TABLE IF EXISTS halls CASCADE;
DROP TYPE IF EXISTS seat_category CASCADE;
DROP TYPE IF EXISTS booking_status CASCADE;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE seat_category  AS ENUM ('standard', 'premium', 'recliner');
CREATE TYPE booking_status AS ENUM ('active', 'cancelled');


-- ---------------------------------------------------------------------------
-- halls — the physical venue. Seat layout is defined once and reused by shows.
-- ---------------------------------------------------------------------------
CREATE TABLE halls (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name          text NOT NULL UNIQUE,
    screen_label  text NOT NULL DEFAULT 'SCREEN',
    row_count     int  NOT NULL CHECK (row_count     > 0),
    seats_per_row int  NOT NULL CHECK (seats_per_row > 0)
);


-- ---------------------------------------------------------------------------
-- seats — one physical seat. The stable identity the whole system points at.
--
-- `position_index` is the 0-based horizontal position the allocation algorithm
-- walks. `seat_number` is what the user reads. They are separate because the
-- algorithm must not depend on human-facing numbering.
--
-- `aisle_after` is what makes adjacency physically honest: it breaks a run even
-- between consecutive seat numbers, so the algorithm never proposes "adjacent"
-- seats with a walkway between them.
-- ---------------------------------------------------------------------------
CREATE TABLE seats (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hall_id        uuid NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
    row_label      text NOT NULL,
    row_index      int  NOT NULL CHECK (row_index      >= 0),
    seat_number    int  NOT NULL CHECK (seat_number    >  0),
    position_index int  NOT NULL CHECK (position_index >= 0),
    category       seat_category NOT NULL DEFAULT 'standard',
    is_blocked     boolean NOT NULL DEFAULT false,
    is_accessible  boolean NOT NULL DEFAULT false,
    aisle_after    boolean NOT NULL DEFAULT false,

    CONSTRAINT seats_unique_label    UNIQUE (hall_id, row_label, seat_number),
    CONSTRAINT seats_unique_position UNIQUE (hall_id, row_index, position_index)
);

CREATE INDEX seats_hall_order_idx ON seats (hall_id, row_index, position_index);


-- ---------------------------------------------------------------------------
-- shows — a screening at a time in a hall. The scope of all availability.
--
-- Prices are integer paise, never floats. ₹250.00 is 25000.
-- ---------------------------------------------------------------------------
CREATE TABLE shows (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    hall_id          uuid NOT NULL REFERENCES halls(id) ON DELETE CASCADE,
    title            text NOT NULL,
    starts_at        timestamptz NOT NULL,
    base_price_paise int  NOT NULL CHECK (base_price_paise > 0),
    is_active        boolean NOT NULL DEFAULT true,

    CONSTRAINT shows_unique_slot UNIQUE (hall_id, starts_at)
);


-- ---------------------------------------------------------------------------
-- bookings — one customer's confirmed purchase.
--
-- `idempotency_key` is unique, which is what makes a double-submitted form or a
-- retry after an ambiguous timeout safe: the second attempt collides instead of
-- creating a second booking.
-- ---------------------------------------------------------------------------
CREATE TABLE bookings (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code            text NOT NULL UNIQUE,
    show_id         uuid NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
    customer_name   text NOT NULL CHECK (length(btrim(customer_name))  > 0),
    customer_phone  text NOT NULL CHECK (length(btrim(customer_phone)) > 0),
    total_paise     int  NOT NULL CHECK (total_paise >= 0),
    status          booking_status NOT NULL DEFAULT 'active',
    idempotency_key uuid NOT NULL UNIQUE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    cancelled_at    timestamptz,
    checked_in_at   timestamptz
);

CREATE INDEX bookings_phone_idx ON bookings (customer_phone);

CREATE INDEX bookings_show_idx ON bookings (show_id, status);


-- ---------------------------------------------------------------------------
-- booking_seats — the join row, and the most important table in the system.
--
-- `show_id` is denormalised from the parent booking on purpose: a unique
-- constraint cannot span a join, so the index below needs both columns present
-- on this one table. Both rows are always written in the same transaction,
-- which is what keeps the denormalisation honest.
--
-- `price_paise` is a snapshot at booking time, so a later price change never
-- rewrites what someone actually paid.
-- ---------------------------------------------------------------------------
CREATE TABLE booking_seats (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id  uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    show_id     uuid NOT NULL REFERENCES shows(id)    ON DELETE CASCADE,
    seat_id     uuid NOT NULL REFERENCES seats(id)    ON DELETE CASCADE,
    price_paise int  NOT NULL CHECK (price_paise >= 0),
    status      booking_status NOT NULL DEFAULT 'active'
);

-- =============================================================================
-- THE GUARANTEE.
--
-- At most one ACTIVE booking row may exist for a given (show, seat). A second
-- concurrent insert does not fail a check we wrote — it fails the index, inside
-- the database, under arbitrary interleaving, across any number of application
-- instances.
--
-- The index is PARTIAL (WHERE status = 'active') so that cancelled rows drop out
-- of it and the seat becomes bookable again. This is why cancellation is a
-- status change and never a DELETE: history is preserved and the seat is freed
-- by the same single write.
-- =============================================================================
CREATE UNIQUE INDEX one_active_booking_per_seat
    ON booking_seats (show_id, seat_id)
    WHERE status = 'active';

-- Supports the availability query's left join.
CREATE INDEX booking_seats_lookup_idx ON booking_seats (show_id, status);


-- ---------------------------------------------------------------------------
-- seat_holds — optional (Phase 6b). Temporary reservation while a user checks out.
--
-- Note the index here is a PLAIN unique index, not a partial one filtered on
-- `expires_at > now()`. A partial index predicate must be IMMUTABLE and now()
-- is not, so Postgres rejects that form. The equivalent guarantee comes from a
-- plain unique index plus an upsert that overwrites an expired row:
--
--   INSERT INTO seat_holds (show_id, seat_id, session_id, expires_at)
--   VALUES (...)
--   ON CONFLICT (show_id, seat_id) DO UPDATE
--     SET session_id = excluded.session_id, expires_at = excluded.expires_at
--     WHERE seat_holds.expires_at <= now();
--
-- Expiry is evaluated LAZILY on read — the availability query ignores any hold
-- whose expires_at has passed. Correctness therefore never depends on a cleanup
-- job running, so a failed reaper can never lock seats permanently.
-- ---------------------------------------------------------------------------
CREATE TABLE seat_holds (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    show_id    uuid NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
    seat_id    uuid NOT NULL REFERENCES seats(id) ON DELETE CASCADE,
    session_id text NOT NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT one_hold_per_seat UNIQUE (show_id, seat_id)
);

CREATE INDEX seat_holds_live_idx ON seat_holds (show_id, expires_at);

COMMIT;
