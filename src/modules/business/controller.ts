import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type { UpdateBotBody, UpdateBusinessBody } from '../../types/business.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  getBusinessService,
  updateBotService,
  updateBusinessService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const getBusiness: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await getBusinessService(user.businessId);
    res.status(200).json(response);
  },
);

export const updateBusiness: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as UpdateBusinessBody;
    const response = await updateBusinessService(user.businessId, body);
    res.status(200).json(response);
  },
);

export const updateBot: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as UpdateBotBody;
    const response = await updateBotService(user.businessId, body);
    res.status(200).json(response);
  },
);
