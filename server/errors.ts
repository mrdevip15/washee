import type { ErrorCode } from '../shared/errors';

const STATUS: Partial<Record<ErrorCode, number>> = {
  VALIDATION: 400,
  WEAK_PIN: 400,
  UNAUTHENTICATED: 401,
  LOGIN_FAILED: 401,
  WRONG_CURRENT_PIN: 403,
  SETUP_CODE_WRONG: 403,
  FORBIDDEN: 403,
  BAD_ORIGIN: 403,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  PHOTO_INVALID: 400,
  TOO_MANY_ATTEMPTS: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
  WHATSAPP_OFFLINE: 503,
  WHATSAPP_PAIR: 502,
  DEMO_PIN: 403,
};

/** Galat yang sengaja dikirim ke web. Selain ini menjadi INTERNAL dan rinciannya hanya masuk log. */
export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    readonly extra: { retryAfter?: number; fields?: string[] } = {},
  ) {
    super(code);
    this.status = STATUS[code] ?? 409;
  }
}
