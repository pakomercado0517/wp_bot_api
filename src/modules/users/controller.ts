import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type { ChangeEmailBody } from '../../types/auth.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { requestEmailChangeService } from '../auth/service.js';
import { getMeService } from './service.js';

export const getMe: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    if (!user) {
      throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
    }

    const response = await getMeService(user.id);
    res.status(200).json(response);
  },
);

export const requestEmailChange: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = req.user;
    if (!user) {
      throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
    }

    const body = req.body as ChangeEmailBody;
    const response = await requestEmailChangeService(user.id, body);
    res.status(200).json(response);
  },
);
