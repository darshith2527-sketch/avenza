import type { Metadata } from 'next';
import Link from 'next/link';
import CinemaExperience from '@/components/cinema/CinemaExperience';
import { sql } from '@/lib/db/client';
import { cinemaShows } from '@/lib/db/cinemaHall';

export const metadata: Metadata = { title: 'Avenza Cinemas — choose your seats' };
export const dynamic = 'force-dynamic';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** 3D movie booking, backed by the real booking engine (Screen 3), with a showtime picker. */
export default async function MoviesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show: wanted } = await searchParams;
  const shows = await cinemaShows(sql);
  if (shows.length === 0) return <p className="p-8 text-center">No upcoming shows right now.</p>;
  const show = shows.find((s) => s.id === wanted) ?? shows[0];
  return (
    <>
      <CinemaExperience key={show.id} showId={show.id} startsAt={show.startsAt} />
      <nav
        aria-label="Showtimes"
        className="fixed top-12 left-1/2 z-20 flex max-w-[95vw] -translate-x-1/2 gap-1.5 overflow-x-auto rounded-full border border-white/10 bg-black/70 p-1.5 backdrop-blur"
      >
        {shows.map((s) => (
          <Link
            key={s.id}
            href={`/movies?show=${s.id}`}
            aria-current={s.id === show.id ? 'true' : undefined}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${s.id === show.id ? 'bg-teal-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}
          >
            {fmt(s.startsAt)}
          </Link>
        ))}
      </nav>
    </>
  );
}
