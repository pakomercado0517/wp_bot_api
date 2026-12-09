import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { conversationIdParamsSchema } from '../../types/conversations.js';
import {
  listConversations,
  listMessages,
  returnHandoff,
  takeHandoff,
} from './controller.js';

export const conversationsRouter: Router = Router();

conversationsRouter.use(authenticate);

conversationsRouter.get('/', listConversations);
conversationsRouter.get(
  '/:id/messages',
  validate({ params: conversationIdParamsSchema }),
  listMessages,
);
conversationsRouter.post(
  '/:id/handoff/take',
  validate({ params: conversationIdParamsSchema }),
  takeHandoff,
);
conversationsRouter.post(
  '/:id/handoff/return',
  validate({ params: conversationIdParamsSchema }),
  returnHandoff,
);
