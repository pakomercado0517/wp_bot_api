import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import { asyncHandler } from '../../utils/async-handler.js';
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
