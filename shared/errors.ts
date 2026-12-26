/** Server hanya mengirim kode; kalimatnya ada di kamus bahasa (shared/i18n). */
export const ERROR_CODES = [
  'VALIDATION',
  'NOT_FOUND',
  'FORBIDDEN',
  'BAD_ORIGIN',
  'INTERNAL',
  'UNAVAILABLE',
  'PAYLOAD_TOO_LARGE',
  'UNAUTHENTICATED',
  'LOGIN_FAILED',
  'TOO_MANY_ATTEMPTS',
  'WRONG_CURRENT_PIN',
  'WEAK_PIN',
  'SETUP_CODE_WRONG',
  'SETUP_DONE',
  'SETUP_REQUIRED',
  'USERNAME_TAKEN',
  'LAST_OWNER',
  'LAST_SERVICE',
  'SERVICE_NOT_FOUND',
  'SERVICE_INACTIVE',
  'EXPRESS_NOT_AVAILABLE',
  'WHOLE_ITEMS_ONLY',
  'TOTAL_TOO_LARGE',
  'PRICE_CHANGED',
  'ID_CONFLICT',
  'STALE',
  'ORDER_CLOSED',
  'CUSTOMER_NOT_FOUND',
  'PAYMENT_TOO_LARGE',
  'TOTAL_BELOW_PAID',
  'REFUND_TOO_LARGE',
  'ACTOR_MISMATCH',
  'EXPENSE_CLOSED',
  'PHOTO_INVALID',
  'PHOTO_LIMIT',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  error: { code: ErrorCode; retryAfter?: number; fields?: string[] };
}
