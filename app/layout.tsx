import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Avenza Cinemas, Bangalore — book seats together',
  description: 'Seat selection for groups: ranked, explained, and never double-booked.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow"
        >
          Skip to content
        </a>
        <header className="border-b border-slate-200">
          <nav aria-label="Main" className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Avenza <span className="text-sm font-normal text-slate-500">· Bangalore</span>
            </Link>
            <div className="flex gap-4 text-sm">
              <Link href="/movies" className="hover:underline">3D Cinema</Link>
              <Link href="/arena" className="hover:underline">Arena</Link>
              <Link href="/tickets" className="hover:underline">My tickets</Link>
            </div>
          </nav>
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 py-6">
          {children}
        </main>
      </body>
    </html>
  );
}
