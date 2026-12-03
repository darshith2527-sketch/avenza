import type { Metadata } from 'next';
import CinemaExperience from '@/components/cinema/CinemaExperience';

export const metadata: Metadata = { title: 'Avenza Cinemas — choose your seats' };

/** Frontend recreation of the 3D movie-seat booking concept. */
export default function MoviesPage() {
  return <CinemaExperience />;
}
