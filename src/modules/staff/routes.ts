import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import {
  createStaffSchema,
  staffIdParamsSchema,
  updateStaffSchema,
} from '../../types/staff.js';
import { createStaff, deleteStaff, listStaff, updateStaff } from './controller.js';

export const staffRouter: Router = Router();

staffRouter.use(authenticate);

staffRouter.get('/', listStaff);
staffRouter.post('/', validate({ body: createStaffSchema }), createStaff);
staffRouter.patch(
  '/:id',
  validate({ params: staffIdParamsSchema, body: updateStaffSchema }),
  updateStaff,
);
staffRouter.delete(
  '/:id',
  validate({ params: staffIdParamsSchema }),
  deleteStaff,
);
