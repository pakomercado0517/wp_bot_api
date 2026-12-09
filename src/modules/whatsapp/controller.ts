import type { Request, RequestHandler, Response } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import type { WhatsappConnectionBody } from '../../types/whatsapp.js';
import { connectWhatsappService } from './service.js';

export const connectWhatsapp: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as WhatsappConnectionBody;
    const response = await connectWhatsappService(body);
    res.status(200).json(response);
  },
);
