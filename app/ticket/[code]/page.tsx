import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { getBooking } from '@/lib/services/bookingService';
import { formatPaise } from '@/lib/utils/money';
import { AppError } from '@/lib/validation/errors';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your ticket — Avenza' };

/** A booking's digital ticket, retrievable any time from its code. */
export default async function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let booking;
  try {
    booking = await getBooking(decodeURIComponent(code));
  } catch (e) {
    if (e instanceof AppError && (e.code === 'BOOKING_NOT_FOUND' || e.code === 'VALIDATION_FAILED')) notFound();
    throw e;
  }
  const qr = await QRCode.toString(booking.code, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  const when = new Date(booking.startsAt).toLocaleString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
  });
  const cancelled = booking.status === 'cancelled';

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-xl font-semibold">{cancelled ? 'Cancelled booking' : 'Your ticket'}</h1>
      <section aria-label="Ticket" className={`mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${cancelled ? 'opacity-60' : ''}`}>
        <div className="p-5">
          <h2 className="text-lg font-semibold">{booking.showTitle}</h2>
          <p className="text-sm text-slate-600">{when} IST</p>
          <p className="mt-1 text-sm text-slate-600">For {booking.customerName}</p>
        </div>
        <div className="flex gap-4 border-t border-dashed border-slate-300 p-5">
          <div
            role="img"
            aria-label={`QR code for booking ${booking.code}`}
            className="h-28 w-28 shrink-0 [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">Seats</dt>
              <dd className="font-semibold">{booking.seats.map((s) => s.label).join(', ')}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">Total</dt>
              <dd className="font-semibold">{formatPaise(booking.totalPaise)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-slate-500">Booking</dt>
              <dd className="font-mono font-semibold">{booking.code}</dd>
            </div>
          </dl>
        </div>
      </section>
      <p className="mt-3 text-xs text-slate-500">Bookmark this page — it's your ticket. Show the QR code at entry.</p>
      <Link href="/movies" className="mt-4 inline-block text-sm font-medium text-teal-700 underline">
        Book more seats
      </Link>
    </div>
  );
}
