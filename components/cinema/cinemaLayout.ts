/**
 * The cinema hall: 8 rows × 14 seats, aisles after seats 3 and 11, the back
 * two rows are recliners. Shaped as SeatRow[] so the existing keyboard
 * navigation (components/seat-map/navigation.ts) works on it unchanged.
 */
import type { Seat, SeatRow } from '@/types';

export const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const SEATS_PER_ROW = 14;
export const AISLES_AFTER = [3, 11]; // 1-based seat numbers

export const MOVIE = {
  title: 'Night Signal',
  rating: 'UA 13+',
  runtime: '2h 14m',
  format: '4K Dolby Atmos',
  showtime: 'Today · 9:45 PM',
  screen: 'Screen 3',
};

export const PRICE = { standard: 25000, recliner: 42000 }; // paise

/** Seats already sold. Fixed, so the demo looks the same on every load. */
const TAKEN = new Set([
  'A5', 'A6', 'B9', 'B10', 'C4', 'C5', 'C6', 'D11', 'D12', 'E7', 'E8',
  'F2', 'F3', 'F13', 'F14', 'G6', 'G7', 'G8', 'H1', 'H12',
]);

export function buildHall(extraTaken: ReadonlySet<string> = new Set()): SeatRow[] {
  return ROWS.map((rowLabel, rowIndex) => ({
    rowLabel,
    rowIndex,
    seats: Array.from({ length: SEATS_PER_ROW }, (_, i): Seat => {
      const id = `${rowLabel}${i + 1}`;
      const recliner = rowIndex >= ROWS.length - 2;
      return {
        id,
        rowLabel,
        rowIndex,
        seatNumber: i + 1,
        positionIndex: i,
        category: recliner ? 'recliner' : 'standard',
        pricePaise: recliner ? PRICE.recliner : PRICE.standard,
        status: TAKEN.has(id) || extraTaken.has(id) ? 'booked' : 'available',
        isAccessible: false,
        aisleAfter: AISLES_AFTER.includes(i + 1),
      };
    }),
  }));
}

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;
