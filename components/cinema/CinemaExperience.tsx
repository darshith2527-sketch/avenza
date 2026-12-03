'use client';

/**
 * Movie booking flow, following the reference video:
 *   map    → 2D seat map: pick seats
 *   view   → 3D: camera flies into your seat; details panel on the right
 *   ticket → confirmation card with a QR code
 *
 * Frontend only: a "booking" lives in component state and is gone on refresh.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Seat } from '@/types';
import { nextPosition, type GridPosition, type NavKey } from '@/components/seat-map/navigation';
import { buildHall, MOVIE, rupees } from './cinemaLayout';
import type { CinemaScene } from './CinemaScene';

type Stage = 'map' | 'view' | 'ticket';
const MAX_SEATS = 8;
const NAV = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export default function CinemaExperience() {
  const [taken, setTaken] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(() => buildHall(taken), [taken]);
  const [selected, setSelected] = useState<string[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('map');
  const [code, setCode] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [webgl, setWebgl] = useState(true);

  const mount = useRef<HTMLDivElement>(null);
  const scene = useRef<CinemaScene | null>(null);

  const seatsById = useMemo(() => new Map(rows.flatMap((r) => r.seats).map((s) => [s.id, s])), [rows]);
  const chosen = selected.map((id) => seatsById.get(id)!).filter(Boolean);
  const total = chosen.reduce((n, s) => n + s.pricePaise, 0);

  useEffect(() => {
    let cancelled = false;
    import('./CinemaScene')
      .then(({ CinemaScene }) => {
        if (cancelled || !mount.current) return;
        try {
          scene.current = new CinemaScene(mount.current, buildHall());
        } catch {
          setWebgl(false);
        }
      })
      .catch(() => setWebgl(false));
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => scene.current?.setStates(rows, new Set(selected)), [rows, selected]);

  const toggle = (seat: Seat) => {
    if (seat.status !== 'available') return setAnnouncement(`${seat.id} is already taken.`);
    if (selected.includes(seat.id)) {
      setSelected(selected.filter((x) => x !== seat.id));
      return setAnnouncement(`${seat.id} removed.`);
    }
    if (selected.length >= MAX_SEATS) return setAnnouncement(`You can pick up to ${MAX_SEATS} seats.`);
    setSelected([...selected, seat.id]);
    setAnnouncement(`${seat.id} selected.`);
  };

  const viewFrom = (id: string) => {
    setViewing(id);
    setStage('view');
    scene.current?.flyToSeat(id);
    setAnnouncement(`View from seat ${id}.`);
  };

  const backToMap = () => {
    setStage('map');
    scene.current?.toOverview();
  };

  const book = () => {
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    setCode('AV-' + Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * 32)]).join(''));
    setStage('ticket');
    setAnnouncement('Booking confirmed.');
  };

  const done = () => {
    setTaken((prev) => new Set([...prev, ...selected]));
    setSelected([]);
    setViewing(null);
    setStage('map');
    scene.current?.toOverview();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage === 'view') backToMap();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#05060a] text-slate-100">
      <div
        ref={mount}
        aria-hidden="true"
        className={`absolute inset-0 transition-opacity duration-700 ${stage === 'view' ? 'opacity-100' : 'opacity-0'}`}
      />

      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 py-3 sm:px-6">
        <p className="text-sm font-semibold tracking-tight">
          Avenza <span className="text-teal-300">Cinemas</span>
        </p>
        <p className="text-right text-xs text-slate-400">
          {MOVIE.title} · {MOVIE.showtime}
        </p>
      </header>

      {stage === 'map' && (
        <SeatMapPanel rows={rows} selected={selected} onToggle={toggle} chosen={chosen} total={total} onView={viewFrom} />
      )}

      {stage === 'view' && viewing && (
        <ViewPanel
          chosen={chosen}
          viewing={viewing}
          total={total}
          onSwitch={viewFrom}
          onBack={backToMap}
          onBook={book}
          webgl={webgl}
        />
      )}

      {stage === 'ticket' && <Ticket code={code} chosen={chosen} total={total} onDone={done} />}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ map */

function SeatMapPanel({
  rows,
  selected,
  onToggle,
  chosen,
  total,
  onView,
}: {
  rows: ReturnType<typeof buildHall>;
  selected: string[];
  onToggle: (s: Seat) => void;
  chosen: Seat[];
  total: number;
  onView: (id: string) => void;
}) {
  const [pos, setPos] = useState<GridPosition>({ row: 0, col: 0 });
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const scroller = useRef<HTMLDivElement>(null);
  // On narrow screens the map scrolls sideways; start centred, not at the left wall.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!NAV.has(e.key)) return;
    e.preventDefault();
    const id = (e.target as HTMLElement).dataset.seat;
    const from = id ? findPos(rows, id) ?? pos : pos;
    const next = nextPosition(rows, from, e.key as NavKey, e.ctrlKey || e.metaKey);
    setPos(next);
    buttons.current.get(rows[next.row].seats[next.col].id)?.focus();
  };

  return (
    <main className="absolute inset-0 flex flex-col items-center overflow-y-auto px-3 pb-36 pt-16 sm:pt-20">
      <h1 className="text-lg font-semibold">Choose your seats</h1>
      <p className="mt-1 text-xs text-slate-400">
        {MOVIE.screen} · {MOVIE.format} · {MOVIE.rating}
      </p>

      {/* curved screen pill */}
      <div className="mt-6 w-full max-w-xl" aria-hidden="true">
        <div className="mx-auto h-3 w-4/5 rounded-[50%] border-t-4 border-slate-200/80 shadow-[0_-12px_30px_-8px_rgba(147,197,253,0.6)]" />
        <p className="mt-1 text-center text-[10px] font-semibold uppercase tracking-[0.4em] text-slate-400">Screen</p>
      </div>

      <div ref={scroller} className="mt-6 w-full max-w-full overflow-x-auto">
        <div role="grid" aria-label="Cinema seats" onKeyDown={onKeyDown} className="mx-auto flex w-max flex-col gap-2 px-2">
          {rows.map((row, r) => (
            <div role="row" key={row.rowLabel} className="flex items-center gap-1.5">
              <span role="rowheader" className="w-5 text-center text-xs text-slate-500">
                {row.rowLabel}
              </span>
              {row.seats.map((seat, c) => {
                const isSel = selected.includes(seat.id);
                const taken = seat.status !== 'available';
                return (
                  <div role="gridcell" key={seat.id} className={seat.aisleAfter ? 'mr-4 sm:mr-6' : undefined}>
                    <button
                      ref={(el) => {
                        if (el) buttons.current.set(seat.id, el);
                      }}
                      type="button"
                      data-seat={seat.id}
                      tabIndex={pos.row === r && pos.col === c ? 0 : -1}
                      onFocus={() => setPos({ row: r, col: c })}
                      onClick={() => onToggle(seat)}
                      aria-pressed={taken ? undefined : isSel}
                      aria-disabled={taken || undefined}
                      aria-label={`Row ${seat.rowLabel} seat ${seat.seatNumber}, ${seat.category === 'recliner' ? 'Recliner' : 'Standard'}, ${rupees(seat.pricePaise)}, ${taken ? 'taken' : isSel ? 'selected' : 'available'}`}
                      className={`h-8 w-8 rounded-t-lg rounded-b-sm text-[10px] font-semibold transition sm:h-9 sm:w-9 ${
                        taken
                          ? 'cursor-not-allowed bg-[#7a1c28] text-[#e7a0aa]'
                          : isSel
                            ? 'bg-teal-400 text-slate-950 shadow-[0_0_14px_rgba(45,212,191,0.7)]'
                            : seat.category === 'recliner'
                              ? 'border border-amber-300/50 bg-slate-700/70 text-slate-300 hover:bg-slate-600'
                              : 'border border-slate-500/50 bg-slate-800 text-slate-400 hover:bg-slate-700'
                      }`}
                    >
                      {taken ? '✕' : isSel ? '✓' : seat.seatNumber}
                    </button>
                  </div>
                );
              })}
              <span aria-hidden="true" className="w-5 text-center text-xs text-slate-500">
                {row.rowLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-400">
        <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-slate-500/50 bg-slate-800" />Available</li>
        <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded bg-teal-400" />Selected</li>
        <li className="flex items-center gap-1.5"><span className="flex h-4 w-4 items-center justify-center rounded bg-[#7a1c28] text-[9px] text-[#e7a0aa]">✕</span>Taken</li>
        <li className="flex items-center gap-1.5"><span className="h-4 w-4 rounded border border-amber-300/50 bg-slate-700/70" />Recliner {rupees(42000)}</li>
        <li>Standard {rupees(25000)}</li>
      </ul>

      <div className="fixed inset-x-0 bottom-0 border-t border-white/10 bg-[#090b12]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {chosen.length ? chosen.map((s) => s.id).join(', ') : 'No seats selected'}
            </p>
            <p className="text-xs text-slate-400">{chosen.length ? `${chosen.length} × · ${rupees(total)}` : 'Tap a seat to pick it'}</p>
          </div>
          <button
            type="button"
            disabled={!chosen.length}
            onClick={() => onView(chosen[0].id)}
            className="rounded-full bg-teal-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            View from seat
          </button>
        </div>
      </div>
    </main>
  );
}

function findPos(rows: ReturnType<typeof buildHall>, id: string): GridPosition | null {
  for (let r = 0; r < rows.length; r++) {
    const c = rows[r].seats.findIndex((s) => s.id === id);
    if (c !== -1) return { row: r, col: c };
  }
  return null;
}

/* ------------------------------------------------------------------ view */

function ViewPanel({
  chosen,
  viewing,
  total,
  onSwitch,
  onBack,
  onBook,
  webgl,
}: {
  chosen: Seat[];
  viewing: string;
  total: number;
  onSwitch: (id: string) => void;
  onBack: () => void;
  onBook: () => void;
  webgl: boolean;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="absolute left-4 top-14 z-10 rounded-full border border-white/15 bg-black/55 px-3.5 py-1.5 text-xs font-medium backdrop-blur hover:bg-black/75 sm:left-6"
      >
        ← Seat map
      </button>
      {!webgl && (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-400">
          The 3D view needs WebGL, which isn't available in this browser.
        </p>
      )}
      <aside
        aria-label="Booking details"
        className="absolute inset-x-3 bottom-3 rounded-2xl border border-white/10 bg-[#0b0e16]/90 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-1/2 sm:w-72 sm:-translate-y-1/2 sm:p-5"
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-teal-300">Now viewing</p>
        <h2 className="mt-1 text-lg font-semibold">{MOVIE.title}</h2>
        <p className="text-xs text-slate-400">
          {MOVIE.showtime} · {MOVIE.screen} · {MOVIE.runtime}
        </p>
        <p className="mt-4 text-[10px] uppercase tracking-[0.2em] text-slate-500">Your seats — tap to look from each</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chosen.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSwitch(s.id)}
              aria-pressed={s.id === viewing}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${s.id === viewing ? 'bg-teal-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
            >
              {s.id}
            </button>
          ))}
        </div>
        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-400">{chosen.length} ticket{chosen.length === 1 ? '' : 's'}</dt>
            <dd>{rupees(total)}</dd>
          </div>
          <div className="flex justify-between text-slate-400">
            <dt>Format</dt>
            <dd>{MOVIE.format}</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={onBook}
          className="mt-4 w-full rounded-full bg-teal-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-300"
        >
          Book {chosen.length} seat{chosen.length === 1 ? '' : 's'} · {rupees(total)}
        </button>
      </aside>
    </>
  );
}

/* ------------------------------------------------------------------ ticket */

function Ticket({ code, chosen, total, onDone }: { code: string; chosen: Seat[]; total: number; onDone: () => void }) {
  return (
    <main className="absolute inset-0 flex items-center justify-center overflow-y-auto p-4">
      <div className="w-full max-w-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-teal-400/15 text-2xl text-teal-300" aria-hidden="true">
          ✓
        </div>
        <h1 className="text-center text-xl font-semibold">You're booked</h1>
        <p className="mt-1 text-center text-xs text-slate-400">Show this at the entrance</p>

        <section aria-label="Ticket" className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1119]">
          <div className="p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-teal-300">{MOVIE.format}</p>
            <h2 className="mt-1 text-lg font-semibold">{MOVIE.title}</h2>
            <p className="text-xs text-slate-400">
              {MOVIE.showtime} · {MOVIE.screen}
            </p>
          </div>
          <div className="relative border-t border-dashed border-white/15">
            <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-[#05060a]" />
            <span className="absolute -right-3 -top-3 h-6 w-6 rounded-full bg-[#05060a]" />
          </div>
          <div className="flex gap-4 p-5">
            <QrCode value={code} />
            <dl className="min-w-0 flex-1 space-y-2 text-sm">
              <div>
                <dt className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Seats</dt>
                <dd className="font-semibold">{chosen.map((s) => s.id).join(', ')}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Total</dt>
                <dd className="font-semibold">{rupees(total)}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Booking</dt>
                <dd className="font-mono font-semibold">{code}</dd>
              </div>
            </dl>
          </div>
        </section>
        <p className="mt-2 text-center text-[10px] text-slate-500">Demo ticket — not valid for entry.</p>
        <button
          type="button"
          onClick={onDone}
          className="mt-4 w-full rounded-full bg-teal-400 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-300"
        >
          Done
        </button>
      </div>
    </main>
  );
}

/** A QR-style pattern drawn from the booking code. Decorative: it is not a scannable QR code. */
function QrCode({ value }: { value: string }) {
  const n = 21;
  let h = 2166136261;
  const cells: boolean[] = [];
  for (let i = 0; i < n * n; i++) {
    h ^= value.charCodeAt(i % value.length) + i;
    h = Math.imul(h, 16777619);
    cells.push(((h >>> 13) & 1) === 1);
  }
  const finder = (x: number, y: number) =>
    [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => {
      const dx = x - fx;
      const dy = y - fy;
      if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null;
      return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
    });
  const inFinder = (x: number, y: number) =>
    [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="h-24 w-24 shrink-0 rounded-md bg-white p-1" role="img" aria-label={`Booking code ${value}`}>
      {cells.map((on, i) => {
        const x = i % n;
        const y = Math.floor(i / n);
        const fill = inFinder(x, y) ? finder(x, y) : on;
        return fill ? <rect key={i} x={x} y={y} width="1" height="1" fill="#0b0e16" /> : null;
      })}
    </svg>
  );
}
