import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type { ConversationIdParams } from '../../types/conversations.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  listConversationsService,
  listMessagesService,
  returnHandoffService,
  takeHandoffService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const listConversations: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await listConversationsService(user.businessId);
    res.status(200).json(response);
  },
);

export const listMessages: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as ConversationIdParams;
    const response = await listMessagesService(id, user.businessId);
    res.status(200).json(response);
  },
);

export const takeHandoff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as ConversationIdParams;
    const response = await takeHandoffService(id, user.businessId);
    res.status(200).json(response);
  },
);

export const returnHandoff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as ConversationIdParams;
    const response = await returnHandoffService(id, user.businessId);
    res.status(200).json(response);
  },
);
