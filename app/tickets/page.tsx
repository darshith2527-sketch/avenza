import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Find my ticket — Avenza' };

/** Look up a ticket by its booking code. */
export default async function FindTicket({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  if (code?.trim()) redirect(`/ticket/${encodeURIComponent(code.trim().toUpperCase())}`);
  return (
    <form className="mx-auto max-w-sm space-y-3" action="/tickets">
      <h1 className="text-xl font-semibold">Find my ticket</h1>
      <label className="block text-sm">
        Booking code
        <input
          name="code"
          required
          placeholder="AV-7K4QX2"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono uppercase"
        />
      </label>
      <button className="rounded-full bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700">Show ticket</button>
    </form>
  );
}
