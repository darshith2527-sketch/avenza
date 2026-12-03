/**
 * The one place HTTP meets the services.
 *
 * Every route body runs inside `handle`, so every failure leaves as the same
 * `{ error: { code, message } }` shape. Unknown errors are logged in full on
 * the server and replaced with a safe generic message — no SQL, stack traces
 * or table names ever reach a client.
 */
import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { AppError, toAppError } from '@/lib/validation/errors';

export async function handle<T>(
  fn: () => Promise<T>,
  successStatus: number | ((body: T) => number) = 200,
): Promise<NextResponse> {
  try {
    const body = await fn();
    const status = typeof successStatus === 'function' ? successStatus(body) : successStatus;
    return NextResponse.json(body, { status });
  } catch (err) {
    const appError = toAppError(err);
    if (!(err instanceof AppError)) {
      const requestId = randomUUID();
      console.error(`[${requestId}] unhandled error`, err);
      const body = appError.toJSON();
      return NextResponse.json({ error: { ...body.error, requestId } }, { status: appError.status });
    }
    return NextResponse.json(appError.toJSON(), { status: appError.status });
  }
}

/** Reads a JSON body, turning malformed JSON into a 400 rather than a 500. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError('VALIDATION_FAILED', "The request couldn't be read. Please try again.");
  }
}

/** Optional opaque session id for seat holds (Phase 6b). */
export function sessionIdOf(request: Request): string | undefined {
  const id = request.headers.get('x-session-id');
  return id && id.length <= 100 ? id : undefined;
}
