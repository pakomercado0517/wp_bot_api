import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/authenticate.js';
import { operatorKeyRateLimit } from '../../middleware/operator-key-rate-limit.js';
import { requireOperatorKey } from '../../middleware/require-operator-key.js';
import { validate } from '../../middleware/validate.js';
import { whatsappConnectionSchema } from '../../types/whatsapp.js';
import {
  connectBusinessWhatsapp,
  connectWhatsapp,
  getBusinessWhatsapp,
} from './controller.js';

const connectionRateLimit = {
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiadas peticiones. Intenta de nuevo más tarde.',
    },
  },
} as const;

export const operatorRouter: Router = Router();

operatorRouter.post(
  '/whatsapp/connection',
  rateLimit(connectionRateLimit),
  operatorKeyRateLimit,
  requireOperatorKey,
  validate({ body: whatsappConnectionSchema }),
  connectWhatsapp,
);

export const businessWhatsappRouter: Router = Router();

businessWhatsappRouter.use(authenticate);
businessWhatsappRouter.get('/', getBusinessWhatsapp);
businessWhatsappRouter.post(
  '/connection',
  rateLimit(connectionRateLimit),
  connectBusinessWhatsapp,
);
