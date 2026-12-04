'use client';

/** Tickets booked in this browser, remembered locally so they're one tap away. */
import Link from 'next/link';
import { useEffect, useState } from 'react';

const KEY = 'avenza-bookings';

export function rememberBooking(code: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!list.includes(code)) localStorage.setItem(KEY, JSON.stringify([code, ...list].slice(0, 30)));
  } catch {
    /* storage unavailable: the ticket page link still works */
  }
}

export default function DeviceBookings() {
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      setCodes(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    } catch {
      setCodes([]);
    }
  }, []);
  if (!codes || codes.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-base font-semibold">Booked on this device</h2>
      <ul className="mt-2 space-y-1">
        {codes.map((c) => (
          <li key={c}>
            <Link href={`/ticket/${c}`} className="font-mono text-sm text-teal-700 underline">
              {c}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
