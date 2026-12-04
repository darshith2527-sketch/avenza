/**
 * Booking-confirmation SMS via Twilio's REST API (no SDK needed).
 *
 * Off unless all three env vars are set, so the app works without an SMS
 * account. A failed SMS never fails a booking: the booking is already
 * committed, the ticket page still works, and the error is logged.
 *
 *   TWILIO_ACCOUNT_SID   ACxxxxxxxx…
 *   TWILIO_AUTH_TOKEN    (secret)
 *   TWILIO_FROM          your Twilio number, e.g. +15551234567
 *   APP_URL              optional, e.g. https://avenza-seats.vercel.app
 */
import type { Booking } from '@/types';

export function smsConfigured(): boolean {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
}

/** 10-digit Indian numbers get +91; numbers with a country code are kept. */
export function toE164(phone: string): string | null {
  const p = phone.replace(/[\s()-]/g, '');
  if (/^\+\d{10,15}$/.test(p)) return p;
  if (/^0?[6-9]\d{9}$/.test(p)) return `+91${p.slice(-10)}`;
  if (/^91[6-9]\d{9}$/.test(p)) return `+${p}`;
  return null;
}

export function confirmationText(b: Booking, appUrl: string): string {
  const when = new Date(b.startsAt).toLocaleString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
  });
  const seats = b.seats.map((s) => s.label).join(', ');
  return `Avenza: booking ${b.code} confirmed. ${b.showTitle}, ${when}. Seats ${seats}. Ticket: ${appUrl.replace(/\/$/, '')}/ticket/${b.code}`;
}

export type SmsResult = { sent: true; id: string } | { sent: false; reason: string };

export async function sendBookingSms(b: Booking, phone: string, appUrl: string, fetchImpl: typeof fetch = fetch): Promise<SmsResult> {
  if (!smsConfigured()) return { sent: false, reason: 'not-configured' };
  const to = toE164(phone);
  if (!to) return { sent: false, reason: 'bad-number' };

  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  try {
    const res = await fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM!, Body: confirmationText(b, appUrl) }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (!res.ok) {
      console.error(`[sms] Twilio refused ${b.code}: ${res.status} ${data.code ?? ''} ${data.message ?? ''}`);
      return { sent: false, reason: `twilio-${res.status}` };
    }
    console.info(`[sms] sent confirmation for ${b.code} (${data.sid})`);
    return { sent: true, id: data.sid ?? '' };
  } catch (err) {
    console.error(`[sms] failed for ${b.code}`, err);
    return { sent: false, reason: 'network' };
  }
}
