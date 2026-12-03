/**
 * The contract shared by the client and the server.
 *
 * `SeatStatus` being a closed union is load-bearing: the compiler finds every
 * switch that forgets a case when the union changes, which is exactly the bug
 * class that produces an unstyled seat on stage.
 */

export type SeatCategory = 'standard' | 'premium' | 'recliner';

/**
 * A seat's status for one show.
 *
 * `selected` is deliberately NOT here. Selection is client-only state and never
 * crosses the wire — the server has no opinion about what a user has clicked.
 */
export type SeatStatus = 'available' | 'booked' | 'held' | 'blocked';

export interface Seat {
  id: string;
  rowLabel: string;
  rowIndex: number;
  seatNumber: number;
  positionIndex: number;
  category: SeatCategory;
  pricePaise: number;
  status: SeatStatus;
  isAccessible: boolean;
  /** True when a physical aisle follows this seat. Breaks adjacency. */
  aisleAfter: boolean;
}

export interface SeatRow {
  rowLabel: string;
  rowIndex: number;
  seats: Seat[];
}

export interface Show {
  id: string;
  title: string;
  startsAt: string;
  hallName: string;
  basePricePaise: number;
  seatsRemaining: number;
}

export interface Availability {
  show: Show;
  rows: SeatRow[];
  totalSeats: number;
  availableSeats: number;
}

/** One candidate group of adjacent seats, as returned by the allocation engine. */
export interface SeatGroup {
  rowLabel: string;
  rowIndex: number;
  startIndex: number;
  seats: Seat[];
  totalPaise: number;
  /** Lower is better. For debugging only — the UI shows `reasons`, never this. */
  score: number;
  /**
   * Why this group was suggested, most important first. Always opens with the
   * togetherness clause ("all 4 together in row F"). Built from the same score
   * breakdown as the ranking, so the explanation cannot contradict the order.
   * Doubles as the recommendation button's accessible name.
   */
  reasons: string[];
}

export type SuggestionStatus = 'OK' | 'NO_ADJACENT_GROUP' | 'INSUFFICIENT_SEATS';

export interface SuggestionResult {
  status: SuggestionStatus;
  /** Populated when status is OK. Up to 3, best first. */
  groups: SeatGroup[];
  /**
   * Populated when status is NO_ADJACENT_GROUP: the best we can do is split the
   * party across rows. Never left empty while enough seats exist somewhere.
   */
  fallback: SeatGroup[];
  /** Human-readable explanation, safe to display verbatim. */
  message: string;
}

export interface Booking {
  code: string;
  showId: string;
  showTitle: string;
  startsAt: string;
  customerName: string;
  seats: Array<{
    seatId: string;
    label: string;
    category: SeatCategory;
    pricePaise: number;
  }>;
  totalPaise: number;
  status: 'active' | 'cancelled';
  createdAt: string;
}

/**
 * One error shape for every failure, so the client has exactly one branch to
 * write. `message` is always safe to display: it never carries SQL, stack
 * traces, table names or internal identifiers.
 */
export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'INVALID_SEAT'
  | 'SEAT_CONFLICT'
  | 'SEAT_HELD'
  | 'HOLD_EXPIRED'
  | 'SHOW_NOT_FOUND'
  | 'SHOW_STARTED'
  | 'BOOKING_NOT_FOUND'
  | 'INSUFFICIENT_SEATS'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: Record<string, unknown>;
  };
}
