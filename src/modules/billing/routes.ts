import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { getOwnerBilling } from './controller.js';

export const billingRouter: Router = Router();

billingRouter.use(authenticate);

billingRouter.get('/', getOwnerBilling);
