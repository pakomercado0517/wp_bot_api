import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import {
  evolutionWebhookBodySchema,
  metaWebhookBodySchema,
  webhookParamsSchema,
} from '../../types/webhook.js';
import {
  handleEvolutionWebhook,
  handleMetaVerification,
  handleMetaWebhook,
} from './controller.js';

export const webhookRouter: Router = Router();

webhookRouter.get('/meta', handleMetaVerification);

webhookRouter.post(
  '/meta',
  validate({
    body: metaWebhookBodySchema,
  }),
  handleMetaWebhook,
);

webhookRouter.post(
  '/evolution/:secret',
  validate({
    params: webhookParamsSchema,
    body: evolutionWebhookBodySchema,
  }),
  handleEvolutionWebhook,
);
