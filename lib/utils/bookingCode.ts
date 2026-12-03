import { randomInt } from 'node:crypto';

/**
 * 32 characters with the look-alikes removed (no 0/O, 1/I), so a code read
 * aloud at a counter or copied off a screenshot survives the trip.
 */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const LENGTH = 6;

/**
 * Generates a booking code like AV-7K4QX2.
 *
 * 32^6 ≈ 1.07 billion combinations from a cryptographic RNG: enough that
 * nobody can cancel someone else's booking by guessing codes. Uniqueness is
 * still enforced by the database; the service retries on the (vanishingly
 * rare) collision rather than trusting probability.
 */
export function generateBookingCode(): string {
  let code = '';
  for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `AV-${code}`;
}
