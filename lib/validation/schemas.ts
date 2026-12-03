/**
 * Request schemas — the only entry point for request parsing.
 *
 * A disabled button in the UI is not a control. Anyone can POST any payload,
 * so every request is parsed here before anything else runs, and routes never
 * validate inline.
 */
import { z } from 'zod';
import { MAX_SEATS_PER_BOOKING } from '@/lib/allocation/findAdjacentGroups';
import { AppError } from './errors';

const uuid = z.string().uuid();

export const groupSizeSchema = z.coerce
  .number({ invalid_type_error: 'Enter a number between 1 and 8.' })
  .int('Enter a whole number between 1 and 8.')
  .min(1, 'Choose at least 1 seat.')
  .max(MAX_SEATS_PER_BOOKING, `You can book up to ${MAX_SEATS_PER_BOOKING} seats at a time.`);

export const suggestSchema = z.object({
  groupSize: groupSizeSchema,
  preferCategory: z.enum(['standard', 'premium', 'recliner']).optional(),
});

/**
 * Indian mobile numbers and international formats: keep digits and a leading
 * plus, then require 10–15 digits.
 */
const phone = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Enter a valid phone number.'));

export const createBookingSchema = z.object({
  showId: uuid,
  seatIds: z
    .array(uuid, { invalid_type_error: 'Choose at least 1 seat.' })
    .min(1, 'Choose at least 1 seat.')
    .max(MAX_SEATS_PER_BOOKING, `You can book up to ${MAX_SEATS_PER_BOOKING} seats at a time.`)
    .refine((ids) => new Set(ids).size === ids.length, 'The same seat was selected twice.'),
  customerName: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(80, 'Name is too long.'),
  customerPhone: phone,
  /** Client-generated UUID. Makes double-clicks and retries safe. */
  idempotencyKey: uuid,
  sessionId: z.string().max(100).optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

/** Booking codes look like AV-7K4QX2. */
export const bookingCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^AV-[2-9A-HJ-NP-Z]{6}$/, "That booking code doesn't look right.");

/**
 * Parses or throws a 400 AppError carrying a per-field message map, so the
 * form can show each error beside the field it belongs to.
 */
export function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  const first = Object.values(fields)[0] ?? 'Please check your details.';
  throw new AppError('VALIDATION_FAILED', first, { fields });
}
