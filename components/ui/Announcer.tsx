'use client';

/**
 * Screen-reader announcements, through two live regions separated by urgency:
 *
 *   polite    (role=status) — routine changes: "Seat F8 selected, 2 seats chosen".
 *   assertive (role=alert)  — things that invalidate the user's intent:
 *                             "F10 was just taken by another customer".
 *
 * Both regions are in the DOM from first render, empty. A live region added at
 * the same moment as its text is often not announced at all.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

type Urgency = 'polite' | 'assertive';
type Announce = (message: string, urgency?: Urgency) => void;

const AnnouncerContext = createContext<Announce>(() => {});

export function useAnnounce(): Announce {
  return useContext(AnnouncerContext);
}

export function AnnouncerProvider({ children }: { children: React.ReactNode }) {
  const [polite, setPolite] = useState('');
  const [assertive, setAssertive] = useState('');
  const timers = useRef<Record<Urgency, ReturnType<typeof setTimeout> | undefined>>({
    polite: undefined,
    assertive: undefined,
  });

  const announce = useCallback<Announce>((message, urgency = 'polite') => {
    const set = urgency === 'polite' ? setPolite : setAssertive;
    // Clear, then set on the next tick, so announcing the same text twice in a
    // row ("Selection cleared" … "Selection cleared") is still spoken.
    set('');
    clearTimeout(timers.current[urgency]);
    timers.current[urgency] = setTimeout(() => set(message), 60);
  }, []);

  const value = useMemo(() => announce, [announce]);

  return (
    <AnnouncerContext.Provider value={value}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="announce-polite">
        {polite}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only" data-testid="announce-assertive">
        {assertive}
      </div>
    </AnnouncerContext.Provider>
  );
}
