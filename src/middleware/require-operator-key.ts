import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AppError } from './error-handler.js';

function keysMatch(provided: string, expected: string): boolean {
  const providedHash = createHash('sha256').update(provided).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

function readOperatorKey(header: string | string[] | undefined): string | undefined {
  if (typeof header === 'string' && header.length > 0) {
    return header;
  }
  return undefined;
}

export const requireOperatorKey: RequestHandler = (req, _res, next) => {
  const provided = readOperatorKey(req.headers['x-operator-key']);
  if (provided === undefined || !keysMatch(provided, env.OPERATOR_ACCESS_KEY)) {
    next(new AppError('Clave de operador inválida', 401, 'OPERATOR_UNAUTHORIZED'));
    return;
  }
  next();
};
