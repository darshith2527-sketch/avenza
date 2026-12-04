import type { Metadata } from 'next';
import CinemaExperience from '@/components/cinema/CinemaExperience';
import { sql } from '@/lib/db/client';
import { nextCinemaShow } from '@/lib/db/cinemaHall';

export const metadata: Metadata = { title: 'Avenza Cinemas — choose your seats' };
export const dynamic = 'force-dynamic';

/** 3D movie booking, backed by the real booking engine (Screen 3). */
export default async function MoviesPage() {
  const show = await nextCinemaShow(sql);
  if (!show) return <p className="p-8 text-center">No upcoming shows right now.</p>;
  return <CinemaExperience showId={show.id} startsAt={show.startsAt} />;
}
