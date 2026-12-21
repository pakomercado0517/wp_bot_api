import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { changeEmailSchema } from '../../types/auth.js';
import { getMe, requestEmailChange } from './controller.js';

export const usersRouter: Router = Router();

const emailChangeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skip: () => env.NODE_ENV === 'test',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Demasiados intentos. Intenta de nuevo más tarde.',
    },
  },
});

usersRouter.get('/me', authenticate, getMe);
usersRouter.post(
  '/email',
  emailChangeRateLimit,
  authenticate,
  validate({ body: changeEmailSchema }),
  requestEmailChange,
);
