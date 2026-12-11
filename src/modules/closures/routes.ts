import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { closureIdParamsSchema, createClosureSchema } from '../../types/closures.js';
import { createClosure, deleteClosure, listClosures } from './controller.js';

export const closuresRouter: Router = Router();

closuresRouter.use(authenticate);

closuresRouter.get('/', listClosures);
closuresRouter.post('/', validate({ body: createClosureSchema }), createClosure);
closuresRouter.delete(
  '/:id',
  validate({ params: closureIdParamsSchema }),
  deleteClosure,
);
