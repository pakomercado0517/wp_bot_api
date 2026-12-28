import { Router } from 'express';
import { operatorKeyRateLimit } from '../../middleware/operator-key-rate-limit.js';
import { requireOperatorKey } from '../../middleware/require-operator-key.js';
import { validate } from '../../middleware/validate.js';
import { updateBotSchema, updateBusinessSchema } from '../../types/business.js';
import { importCatalogSchema } from '../../types/catalog.js';
import { operatorBusinessIdParamsSchema } from '../../types/operator.js';
import { createStaffSchema } from '../../types/staff.js';
import {
  createInvite,
  createStaff,
  getBusiness,
  getWhatsapp,
  importCatalog,
  listBusinesses,
  listCatalog,
  listStaff,
  updateBot,
  updateBusiness,
} from './controller.js';

export const operatorConsoleRouter: Router = Router();

operatorConsoleRouter.use(operatorKeyRateLimit);
operatorConsoleRouter.use(requireOperatorKey);

operatorConsoleRouter.post('/invites', createInvite);
operatorConsoleRouter.get('/businesses', listBusinesses);
operatorConsoleRouter.get(
  '/businesses/:businessId',
  validate({ params: operatorBusinessIdParamsSchema }),
  getBusiness,
);
operatorConsoleRouter.patch(
  '/businesses/:businessId',
  validate({
    params: operatorBusinessIdParamsSchema,
    body: updateBusinessSchema,
  }),
  updateBusiness,
);
operatorConsoleRouter.patch(
  '/businesses/:businessId/bot',
  validate({
    params: operatorBusinessIdParamsSchema,
    body: updateBotSchema,
  }),
  updateBot,
);
operatorConsoleRouter.get(
  '/businesses/:businessId/catalog',
  validate({ params: operatorBusinessIdParamsSchema }),
  listCatalog,
);
operatorConsoleRouter.post(
  '/businesses/:businessId/catalog/import',
  validate({
    params: operatorBusinessIdParamsSchema,
    body: importCatalogSchema,
  }),
  importCatalog,
);
operatorConsoleRouter.get(
  '/businesses/:businessId/staff',
  validate({ params: operatorBusinessIdParamsSchema }),
  listStaff,
);
operatorConsoleRouter.post(
  '/businesses/:businessId/staff',
  validate({
    params: operatorBusinessIdParamsSchema,
    body: createStaffSchema,
  }),
  createStaff,
);
operatorConsoleRouter.get(
  '/businesses/:businessId/whatsapp',
  validate({ params: operatorBusinessIdParamsSchema }),
  getWhatsapp,
);
