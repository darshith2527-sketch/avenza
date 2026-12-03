import type { Metadata } from 'next';
import ArenaExperience from '@/components/arena/ArenaExperience';

export const metadata: Metadata = {
  title: 'Halden Arena — Ravens vs Atlas',
};

/** Frontend recreation of the 3D arena ticketing concept. Full-screen, no site chrome. */
export default function ArenaPage() {
  return <ArenaExperience />;
}
