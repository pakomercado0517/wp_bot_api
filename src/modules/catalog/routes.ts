import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import {
  catalogIdParamsSchema,
  createCatalogItemSchema,
  updateCatalogItemSchema,
} from '../../types/catalog.js';
import {
  createCatalogItem,
  deleteCatalogItem,
  getCatalogItem,
  listCatalog,
  updateCatalogItem,
} from './controller.js';

export const catalogRouter: Router = Router();

catalogRouter.use(authenticate);

catalogRouter.get('/', listCatalog);
catalogRouter.post('/', validate({ body: createCatalogItemSchema }), createCatalogItem);
catalogRouter.get(
  '/:id',
  validate({ params: catalogIdParamsSchema }),
  getCatalogItem,
);
catalogRouter.patch(
  '/:id',
  validate({ params: catalogIdParamsSchema, body: updateCatalogItemSchema }),
  updateCatalogItem,
);
catalogRouter.delete(
  '/:id',
  validate({ params: catalogIdParamsSchema }),
  deleteCatalogItem,
);
