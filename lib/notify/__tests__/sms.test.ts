import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Booking } from '@/types';
import { confirmationText, sendBookingSms, toE164 } from '../sms';

const booking = {
  code: 'AV-KWEDRE', showId: 'x', showTitle: 'Night Signal', startsAt: '2026-12-04T09:00:00Z', customerName: 'A',
  seats: [{ seatId: '1', label: 'A7', category: 'standard', pricePaise: 25000 }, { seatId: '2', label: 'A8', category: 'standard', pricePaise: 25000 }],
  totalPaise: 50000, status: 'active', createdAt: '2026-12-04T05:00:00Z',
} as Booking;

const env = (on: boolean) => {
  for (const [k, v] of Object.entries({ TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM: '+15550001111' }))
    on ? vi.stubEnv(k, v) : vi.stubEnv(k, '');
};
afterEach(() => vi.unstubAllEnvs());

describe('sms', () => {
  it('normalises Indian and international numbers', () => {
    expect(toE164('98765 43210')).toBe('+919876543210');
    expect(toE164('09876543210')).toBe('+919876543210');
    expect(toE164('919876543210')).toBe('+919876543210');
    expect(toE164('+447911123456')).toBe('+447911123456');
    expect(toE164('12345')).toBeNull();
  });

  it('writes a short message with seats, time in IST and the ticket link', () => {
    const t = confirmationText(booking, 'https://avenza-seats.vercel.app/');
    expect(t).toContain('AV-KWEDRE');
    expect(t).toContain('Seats A7, A8');
    expect(t).toContain('2:30 pm');
    expect(t).toContain('https://avenza-seats.vercel.app/ticket/AV-KWEDRE');
    expect(t.length).toBeLessThan(160);
  });

  it('does nothing when Twilio is not configured', async () => {
    env(false);
    const f = vi.fn();
    expect(await sendBookingSms(booking, '9876543210', 'https://x', f)).toEqual({ sent: false, reason: 'not-configured' });
    expect(f).not.toHaveBeenCalled();
  });

  it('posts to Twilio with basic auth and the right fields', async () => {
    env(true);
    const f = vi.fn(async () => new Response(JSON.stringify({ sid: 'SM1' }), { status: 201 }));
    expect(await sendBookingSms(booking, '9876543210', 'https://x', f as unknown as typeof fetch)).toEqual({ sent: true, id: 'SM1' });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('AC123:tok').toString('base64')}`);
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(body.get('To')).toBe('+919876543210');
    expect(body.get('From')).toBe('+15550001111');
  });

  it('a Twilio refusal or network error never throws', async () => {
    env(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refuse = vi.fn(async () => new Response(JSON.stringify({ code: 21608, message: 'unverified' }), { status: 400 }));
    expect(await sendBookingSms(booking, '9876543210', 'https://x', refuse as unknown as typeof fetch)).toEqual({ sent: false, reason: 'twilio-400' });
    const boom = vi.fn(async () => { throw new Error('down'); });
    expect(await sendBookingSms(booking, '9876543210', 'https://x', boom as unknown as typeof fetch)).toEqual({ sent: false, reason: 'network' });
  });
});
