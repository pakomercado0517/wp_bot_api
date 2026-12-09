import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { updateBotSchema, updateBusinessSchema } from '../../types/business.js';
import { getBusiness, updateBot, updateBusiness } from './controller.js';

export const businessRouter: Router = Router();

businessRouter.use(authenticate);

businessRouter.get('/', getBusiness);
businessRouter.patch('/', validate({ body: updateBusinessSchema }), updateBusiness);
businessRouter.patch('/bot', validate({ body: updateBotSchema }), updateBot);
