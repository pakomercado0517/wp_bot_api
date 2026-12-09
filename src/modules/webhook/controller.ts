import type { Request, RequestHandler, Response } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import type {
  EvolutionWebhookBody,
  MetaWebhookBody,
  WebhookParams,
} from '../../types/webhook.js';
import {
  processEvolutionWebhook,
  processMetaWebhook,
  verifyMetaSubscription,
} from './service.js';

export const handleEvolutionWebhook: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { secret } = req.params as WebhookParams;
    const body = req.body as EvolutionWebhookBody;
    const result = await processEvolutionWebhook(secret, body);
    res.status(200).json(result);
  },
);

export const handleMetaVerification: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const challenge = verifyMetaSubscription(req.query);
    res.status(200).type('text/plain').send(challenge);
  },
);

export const handleMetaWebhook: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const body = req.body as MetaWebhookBody;
    const result = await processMetaWebhook(
      req.rawBody,
      req.header('x-hub-signature-256'),
      body,
    );
    res.status(200).json(result);
  },
);
