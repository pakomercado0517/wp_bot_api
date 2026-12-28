import type { IncomingMessage } from 'node:http';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { brandAssetsDir } from './lib/brand-assets.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { appointmentsRouter } from './modules/appointments/index.js';
import { authRouter } from './modules/auth/index.js';
import { billingRouter } from './modules/billing/index.js';
import { businessRouter } from './modules/business/index.js';
import { catalogRouter } from './modules/catalog/index.js';
import { closuresRouter } from './modules/closures/index.js';
import { conversationsRouter } from './modules/conversations/index.js';
import { healthRouter } from './modules/health/index.js';
import { operatorConsoleRouter } from './modules/operator/index.js';
import { businessWhatsappRouter, operatorRouter } from './modules/whatsapp/index.js';
import { staffRouter } from './modules/staff/index.js';
import { usersRouter } from './modules/users/index.js';
import { webhookRouter } from './modules/webhook/index.js';

const WEBHOOK_SECRET_IN_PATH = /\/webhooks\/evolution\/[^/?#]+/g;

function redactWebhookUrl(url: string): string {
  return url.replace(WEBHOOK_SECRET_IN_PATH, '/webhooks/evolution/[Redacted]');
}

type RequestWithLogFields = IncomingMessage & {
  id?: string | number;
  originalUrl?: string;
};

function serializeRequest(req: RequestWithLogFields): Record<string, string> {
  const serialized: Record<string, string> = {};
  if (req.id !== undefined) {
    serialized.id = String(req.id);
  }
  if (req.method !== undefined) {
    serialized.method = req.method;
  }
  if (typeof req.url === 'string') {
    serialized.url = redactWebhookUrl(req.url);
  }
  if (typeof req.originalUrl === 'string') {
    serialized.originalUrl = redactWebhookUrl(req.originalUrl);
  }
  return serialized;
}

function trustProxySetting(value: string): boolean | number | string {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  if (/^\d+$/.test(value)) {
    return Number(value);
  }
  return value;
}

const panelRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    const path = req.originalUrl.split('?')[0] ?? '';
    return (
      path.startsWith('/api/operator') ||
      path === '/api/business/whatsapp/connection'
    );
  },
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiadas peticiones. Intenta de nuevo más tarde.',
    },
  },
});

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY !== undefined) {
    app.set('trust proxy', trustProxySetting(env.TRUST_PROXY));
  }
  app.use(helmet());
  // En production, env exige PANEL_ORIGIN; sin él no se arranca con CORS abierto.
  if (env.PANEL_ORIGIN !== undefined) {
    app.use(cors({ origin: env.PANEL_ORIGIN }));
  } else {
    app.use(cors());
  }
  app.use(
    express.json({
      limit: '1mb',
      verify(req, _res, buf) {
        (req as Request).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: env.NODE_ENV !== 'test',
      serializers: {
        req: serializeRequest,
      },
    }),
  );

  app.use('/health', healthRouter);
  app.use(
    '/brand',
    (_req, res, next) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    },
    express.static(brandAssetsDir(), {
      index: false,
      fallthrough: true,
      dotfiles: 'deny',
    }),
  );
  app.use('/webhooks', webhookRouter);
  app.use('/api', panelRateLimit);
  app.use('/api/operator', operatorConsoleRouter);
  app.use('/api/operator', operatorRouter);
  app.use('/api/business/whatsapp', businessWhatsappRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/business/billing', billingRouter);
  app.use('/api/business', businessRouter);
  app.use('/api/catalog', catalogRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/closures', closuresRouter);
  app.use('/api/appointments', appointmentsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
