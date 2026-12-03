import Link from 'next/link';
import { listShows } from '@/lib/services/availability';
import { sql } from '@/lib/db/client';
import { ensureUpcomingShows } from '@/lib/db/upcomingShows';
import { formatPaise } from '@/lib/utils/money';

export const dynamic = 'force-dynamic';

const when = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});

export default async function ShowListPage() {
  // Top up future shows so a long-running demo never runs out of bookable
  // shows. Idempotent and race-safe (see upcomingShows.ts); a failure here
  // must never stop the page from listing what already exists.
  await ensureUpcomingShows(sql).catch((err) => console.error('show top-up failed', err));
  const shows = await listShows();

  return (
    <section aria-labelledby="shows-heading">
      <h1 id="shows-heading" className="text-2xl font-semibold tracking-tight">
        Choose a show
      </h1>
      <p className="mt-1 text-slate-600">Hall 1 · tell us how many of you there are and we'll find seats together.</p>

      {shows.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-slate-300 p-6 text-slate-600">
          No shows are scheduled right now.
        </p>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {shows.map((show) => (
            <li key={show.id}>
              <Link
                href={`/show/${show.id}`}
                className="block rounded-lg border border-slate-300 p-4 transition hover:border-slate-500 hover:shadow-sm"
              >
                <span className="block text-lg font-medium">{show.title}</span>
                <span className="mt-1 block text-slate-700">{when.format(new Date(show.startsAt))}</span>
                <span className="mt-2 flex justify-between text-sm text-slate-600">
                  <span>From {formatPaise(show.basePricePaise)}</span>
                  <span>
                    {show.seatsRemaining === 0 ? 'Sold out' : `${show.seatsRemaining} seats left`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
