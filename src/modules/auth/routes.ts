import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { requireOperatorKey } from '../../middleware/require-operator-key.js';
import { validate } from '../../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../../types/auth.js';
import {
  forgotPassword,
  login,
  logout,
  refresh,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
  confirmEmailChange,
} from './controller.js';

export const authRouter: Router = Router();

const authRateLimit = rateLimit({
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

authRouter.post(
  '/register',
  authRateLimit,
  requireOperatorKey,
  validate({ body: registerSchema }),
  register,
);
authRouter.post('/login', authRateLimit, validate({ body: loginSchema }), login);
authRouter.post('/refresh', authRateLimit, validate({ body: refreshSchema }), refresh);
authRouter.post('/logout', validate({ body: logoutSchema }), logout);
authRouter.post(
  '/forgot-password',
  authRateLimit,
  validate({ body: forgotPasswordSchema }),
  forgotPassword,
);
authRouter.post(
  '/reset-password',
  authRateLimit,
  validate({ body: resetPasswordSchema }),
  resetPassword,
);
authRouter.post(
  '/verify-email',
  authRateLimit,
  validate({ body: verifyEmailSchema }),
  verifyEmail,
);
authRouter.post(
  '/confirm-email-change',
  authRateLimit,
  validate({ body: verifyEmailSchema }),
  confirmEmailChange,
);
authRouter.post(
  '/resend-verification',
  authRateLimit,
  validate({ body: resendVerificationSchema }),
  resendVerification,
);
