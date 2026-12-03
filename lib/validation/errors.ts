/**
 * The error contract.
 *
 * Every failure becomes an AppError with a stable `code` for the client to
 * switch on and a `message` that is always safe to show a user verbatim. Raw
 * database errors never cross this boundary: they are logged server-side and
 * replaced with a generic message.
 */
import type { ApiError, ApiErrorCode } from '@/types';

const STATUS: Record<ApiErrorCode, number> = {
  VALIDATION_FAILED: 400,
  INVALID_SEAT: 400,
  SEAT_CONFLICT: 409,
  SEAT_HELD: 409,
  HOLD_EXPIRED: 409,
  SHOW_NOT_FOUND: 404,
  SHOW_STARTED: 409,
  BOOKING_NOT_FOUND: 404,
  INSUFFICIENT_SEATS: 409,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: ApiErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }

  toJSON(): ApiError {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

/** Postgres SQLSTATE classes that mean "the database is not reachable". */
const CONNECTION_CODES = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', '57P01', '57P03', '08000', '08001', '08006']);

/**
 * Converts anything thrown into an AppError. Known AppErrors pass through;
 * connection failures become a 503 with a retry-friendly message; everything
 * else becomes a 500 that reveals nothing about the internals.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
  if (CONNECTION_CODES.has(code)) {
    return new AppError(
      'SERVICE_UNAVAILABLE',
      "Can't reach the booking system right now. Your selection is safe — please try again.",
    );
  }

  return new AppError('INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
}
