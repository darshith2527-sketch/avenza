import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getAvailability } from '@/lib/services/availability';
import { AppError } from '@/lib/validation/errors';
import SeatPicker from '@/components/booking/SeatPicker';

export const dynamic = 'force-dynamic';

const when = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});

export default async function ShowPage({ params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;

  let availability;
  try {
    availability = await getAvailability(showId);
  } catch (err) {
    if (err instanceof AppError && err.code === 'SHOW_NOT_FOUND') notFound();
    throw err;
  }

  const { show } = availability;
  return (
    <>
      <Link href="/" className="text-sm text-slate-700 underline-offset-4 hover:underline">
        ← All shows
      </Link>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{show.title}</h1>
        <p className="text-slate-700">
          {when.format(new Date(show.startsAt))} · {show.hallName} ·{' '}
          <span data-testid="seats-left">{availability.availableSeats} seats left</span>
        </p>
      </div>
      <SeatPicker availability={availability} />
    </>
  );
}
