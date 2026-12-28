import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../config/env.js';

const WINDOW_MS = 15 * 60 * 1000;
const FAILED_KEY_LIMIT = 20;

type OperatorKeyRateLimitOptions = {
  /** Si se omite, el límite solo aplica en production. */
  enabled?: boolean;
};

export function createOperatorKeyRateLimit(
  options: OperatorKeyRateLimitOptions = {},
): RateLimitRequestHandler {
  const enabled = options.enabled ?? env.NODE_ENV === 'production';

  return rateLimit({
    windowMs: WINDOW_MS,
    limit: FAILED_KEY_LIMIT,
    skipSuccessfulRequests: true,
    // Solo un 401 de clave consume cupo. 200, 400, 404 y 502 no cuentan.
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    skip: () => !enabled,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Demasiados intentos. Intenta de nuevo más tarde.',
      },
    },
  });
}

export const operatorKeyRateLimit = createOperatorKeyRateLimit();
