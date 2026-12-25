import type { ApiErrorBody, ErrorCode } from '../../../shared/errors';
import type { Dictionary } from '../../../shared/i18n';

export class ApiFailure extends Error {
  constructor(
    readonly code: ErrorCode | 'NETWORK',
    readonly retryAfter?: number,
  ) {
    super(code);
  }
}

/** Kode galat dari server menjadi kalimat dalam bahasa yang sedang dipakai. */
export function errorText(t: Dictionary, error: unknown): string {
  if (!(error instanceof ApiFailure)) return t.errors.INTERNAL;
  const text = t.errors[error.code] ?? t.errors.INTERNAL;
  return error.retryAfter ? `${text} ${t.retryIn(Math.ceil(error.retryAfter / 60))}` : text;
}

export const failedWith = (error: unknown, ...codes: ApiFailure['code'][]) => error instanceof ApiFailure && codes.includes(error.code);

export async function api<T = void>(method: 'GET' | 'POST' | 'PUT', path: string, body?: object): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    text = await response.text();
  } catch {
    throw new ApiFailure('NETWORK');
  }
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Bukan jawaban server kita, misalnya halaman galat dari proxy.
    throw new ApiFailure(response.ok ? 'INTERNAL' : 'UNAVAILABLE');
  }
  if (!response.ok) {
    const error = (data as ApiErrorBody | undefined)?.error;
    throw new ApiFailure(error?.code ?? (response.status >= 502 ? 'UNAVAILABLE' : 'INTERNAL'), error?.retryAfter);
  }
  return data as T;
}
