'use client';

/**
 * The on-screen layer over the 3D arena: header, hover tooltip, back control
 * and the seat bar. All lettering here is HTML, so it stays crisp and readable
 * by screen readers; the canvas draws only the venue.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArenaScene, ArenaView, SeatInfo, SectionInfo } from './ArenaScene';

type Hover = (SectionInfo & { x: number; y: number }) | null;

const BACK_LABEL: Record<ArenaView, string> = {
  overview: '',
  section: 'Arena',
  seat: 'Section',
  seatview: 'Seat',
};

export default function ArenaExperience() {
  const mount = useRef<HTMLDivElement>(null);
  const scene = useRef<ArenaScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Hover>(null);
  const [view, setView] = useState<ArenaView>('overview');
  const [section, setSection] = useState<SectionInfo | null>(null);
  const [seat, setSeat] = useState<SeatInfo | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    let cancelled = false;
    // Three.js is loaded on the client only, after first paint.
    import('./ArenaScene')
      .then(({ ArenaScene }) => {
        if (cancelled || !mount.current) return;
        try {
          scene.current = new ArenaScene(mount.current, {
            onHoverSection: setHover,
            onViewChange: (v, sec, st) => {
              setView(v);
              setSection(sec);
              setSeat(st);
              setHover(null);
              setAnnouncement(
                v === 'overview'
                  ? 'Arena overview.'
                  : v === 'section' && sec
                    ? `${sec.name}. From $${sec.price}. Choose a seat.`
                    : v === 'seat' && st
                      ? `${st.sectionName}, row ${st.row}, seat ${st.seat} selected. $${st.price}.`
                      : v === 'seatview'
                        ? 'View from your seat.'
                        : '',
              );
            },
          });
          setReady(true);
        } catch {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const back = useCallback(() => scene.current?.back(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && view !== 'overview') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, back]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05060b] font-sans text-[#efe9dc]">
      <div ref={mount} className="absolute inset-0" aria-hidden="true" />
      {/* soft vignette, as in the reference's dark overview */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${view === 'overview' ? 'opacity-100' : 'opacity-40'}`}
        style={{ background: 'radial-gradient(ellipse at center, transparent 45%, rgba(3,4,8,0.75) 100%)' }}
      />

      {/* header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 sm:p-6">
        <p className="whitespace-nowrap text-[11px] font-black uppercase tracking-[0.28em] sm:text-xs">
          Halden <span className="text-[#e0a447]">Arena</span>
        </p>
        <p className="text-right text-[10px] font-bold uppercase leading-relaxed tracking-[0.22em] text-[#efe9dc]/90 sm:text-[11px]">
          <span className="whitespace-nowrap">Ravens vs Atlas</span>
          <span className="hidden sm:inline"> · </span>
          <br className="sm:hidden" />
          <span className="whitespace-nowrap">Tonight 7:30 PM</span>
        </p>
      </header>

      {/* back control (not visible in the reference, needed to navigate) */}
      {view !== 'overview' && (
        <button
          type="button"
          onClick={back}
          className="absolute left-4 top-12 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] backdrop-blur transition hover:bg-black/75 sm:left-6 sm:top-14"
        >
          ← {BACK_LABEL[view]}
        </button>
      )}

      {/* hover tooltip, as in the reference: name, then "1 SEAT FROM $…" */}
      {hover && view === 'overview' && (
        <div
          role="tooltip"
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-white/20 bg-[#0d0f15]/90 px-3 py-2 shadow-lg backdrop-blur-sm"
          style={{ left: hover.x, top: hover.y - 8 }}
        >
          <p className="text-[11px] font-bold leading-tight">{hover.name}</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#efe9dc]/75">
            1 seat from ${hover.price.toLocaleString('en-US')}
          </p>
        </div>
      )}

      {/* hint line for the current step */}
      {ready && (view === 'overview' || view === 'section') && (
        <p className="pointer-events-none absolute inset-x-0 bottom-5 text-center text-[10px] font-semibold uppercase tracking-[0.24em] text-[#efe9dc]/55">
          {view === 'overview' ? 'Select a section' : `${section?.name ?? ''} · from $${section?.price.toLocaleString('en-US') ?? ''} · select a seat`}
        </p>
      )}

      {/* seat bar */}
      {seat && (view === 'seat' || view === 'seatview') && (
        <div className="absolute inset-x-0 bottom-4 flex justify-center px-3">
          <div className="flex w-full max-w-xl items-center gap-3 rounded-2xl border border-white/15 bg-[#0d0f15]/85 py-1.5 pl-4 pr-1.5 shadow-2xl backdrop-blur sm:rounded-full sm:pl-5">
            <p className="min-w-0 flex-1 text-[10px] font-bold uppercase leading-snug tracking-[0.14em] sm:truncate sm:text-[11px]">
              <span className="whitespace-nowrap">{seat.sectionName}</span>
              <span className="hidden sm:inline"> · </span>
              <br className="sm:hidden" />
              <span className="whitespace-nowrap text-[#efe9dc]/80 sm:text-inherit">
                Row {seat.row} · Seat {seat.seat}
              </span>
            </p>
            <p className="text-sm font-black">${seat.price.toLocaleString('en-US')}</p>
            {view === 'seat' ? (
              <button
                type="button"
                onClick={() => scene.current?.viewFromSeat()}
                className="rounded-full bg-[#f2b544] px-4 py-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#17130a] transition hover:bg-[#ffc659]"
              >
                View from seat
              </button>
            ) : (
              <button
                type="button"
                onClick={back}
                className="rounded-full bg-[#f2b544] px-4 py-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#17130a] transition hover:bg-[#ffc659]"
              >
                Back to seat
              </button>
            )}
          </div>
        </div>
      )}

      {!ready && !failed && (
        <p className="absolute inset-0 flex items-center justify-center text-[11px] font-bold uppercase tracking-[0.3em] text-[#efe9dc]/60">
          Loading arena…
        </p>
      )}
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-[#efe9dc]/80">
          This view needs WebGL, which isn't available in this browser.
        </p>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
