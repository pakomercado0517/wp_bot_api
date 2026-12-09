import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'password',
      'passwordHash',
      'token',
      'accessToken',
      'appSecret',
      'authorization',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.accessToken',
      '*.appSecret',
      'req.headers.authorization',
      'req.headers["x-operator-key"]',
    ],
    censor: '[Redacted]',
  },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
          },
        },
      }
    : {}),
});
