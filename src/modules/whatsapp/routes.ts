import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireOperatorKey } from '../../middleware/require-operator-key.js';
import { validate } from '../../middleware/validate.js';
import { whatsappConnectionSchema } from '../../types/whatsapp.js';
import { connectWhatsapp } from './controller.js';

export const operatorRouter: Router = Router();

const operatorRateLimit = rateLimit({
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
});

operatorRouter.post(
  '/whatsapp/connection',
  operatorRateLimit,
  requireOperatorKey,
  validate({ body: whatsappConnectionSchema }),
  connectWhatsapp,
);
