import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import { asyncHandler } from '../../utils/async-handler.js';
import type { WhatsappConnectionBody } from '../../types/whatsapp.js';
import { connectWhatsappService, getWhatsappStatusService } from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const connectWhatsapp: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as WhatsappConnectionBody;
    const response = await connectWhatsappService(body.businessId);
    res.status(200).json(response);
  },
);

export const getBusinessWhatsapp: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await getWhatsappStatusService(user.businessId);
    res.status(200).json(response);
  },
);

export const connectBusinessWhatsapp: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await connectWhatsappService(user.businessId);
    res.status(200).json(response);
  },
);
