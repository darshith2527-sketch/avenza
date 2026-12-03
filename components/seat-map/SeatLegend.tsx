/**
 * The legend shows glyph AND border style, not just colour swatches, so the
 * mapping is learnable from the legend itself. It reuses the map's own style
 * tables, so it cannot drift from what the map draws.
 */
import type { SeatCategory } from '@/types';
import { formatPaise, seatPricePaise } from '@/lib/utils/money';
import { CATEGORY_BAR, CATEGORY_NAME, STATE_CLASSES, STATE_GLYPH, STATE_NAME, type VisualState } from './seatStyles';

const STATES: VisualState[] = ['available', 'selected', 'recommended', 'booked', 'held', 'blocked'];
const CATEGORIES: SeatCategory[] = ['standard', 'premium', 'recliner'];

export default function SeatLegend({ basePricePaise }: { basePricePaise: number }) {
  return (
    <div className="flex flex-col gap-3 text-sm sm:flex-row sm:flex-wrap sm:gap-x-8">
      <ul aria-label="Seat states" className="flex flex-wrap gap-x-4 gap-y-2">
        {STATES.map((state) => (
          <li key={state} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 items-center justify-center rounded-t-md rounded-b-sm text-xs ${STATE_CLASSES[state]}`}
            >
              {STATE_GLYPH[state] ?? ''}
            </span>
            {STATE_NAME[state]}
          </li>
        ))}
      </ul>
      <ul aria-label="Seat categories and prices" className="flex flex-wrap gap-x-4 gap-y-2">
        {CATEGORIES.map((c) => (
          <li key={c} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-1.5 w-6 rounded ${CATEGORY_BAR[c]}`} />
            {CATEGORY_NAME[c]} {formatPaise(seatPricePaise(basePricePaise, c))}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true">♿</span> Wheelchair space
        </li>
      </ul>
    </div>
  );
}
