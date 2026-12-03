import type { Page, APIRequestContext } from '@playwright/test';

export async function resetDemo(request: APIRequestContext) {
  const res = await request.post('/api/dev/reset');
  if (!res.ok()) throw new Error(`reset failed: ${res.status()} — is ENABLE_DEV_ROUTES=true?`);
}

export async function firstShowId(request: APIRequestContext): Promise<string> {
  const res = await request.get('/api/shows');
  const { shows } = await res.json();
  return shows[0].id;
}

/** Books seats directly through the API, as "another customer" would. */
export async function bookAsSomeoneElse(request: APIRequestContext, showId: string, labels: string[]) {
  const seats = await (await request.get(`/api/shows/${showId}/seats`)).json();
  const ids = labels.map((label) => {
    for (const row of seats.rows) for (const s of row.seats) if (`${s.rowLabel}${s.seatNumber}` === label) return s.id;
    throw new Error(`no seat ${label}`);
  });
  const res = await request.post('/api/bookings', {
    data: { showId, seatIds: ids, customerName: 'Someone Else', customerPhone: '9000000000', idempotencyKey: crypto.randomUUID() },
  });
  if (res.status() !== 201) throw new Error(`booking failed: ${res.status()}`);
}

/** The seat button for a label, e.g. 'F8'. */
export function seat(page: Page, label: string) {
  const m = label.match(/^([A-Z])(\d+)$/)!;
  return page.getByRole('button', { name: new RegExp(`^Row ${m[1]} seat ${m[2]},`) });
}

/** Label of the currently focused seat, e.g. 'F8', or null. */
export async function focusedSeat(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const name = document.activeElement?.getAttribute('aria-label') ?? '';
    const m = name.match(/^Row ([A-Z]) seat (\d+),/);
    return m ? `${m[1]}${m[2]}` : null;
  });
}

export async function announced(page: Page, urgency: 'polite' | 'assertive' = 'polite') {
  return page.getByTestId(`announce-${urgency}`);
}
