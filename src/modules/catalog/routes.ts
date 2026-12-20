import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import {
  catalogIdParamsSchema,
  createCatalogItemSchema,
  importCatalogSchema,
  updateCatalogItemSchema,
} from '../../types/catalog.js';
import {
  createCatalogItem,
  deleteCatalogItem,
  getCatalogItem,
  importCatalog,
  listCatalog,
  updateCatalogItem,
} from './controller.js';

export const catalogRouter: Router = Router();

catalogRouter.use(authenticate);

catalogRouter.get('/', listCatalog);
catalogRouter.post('/', validate({ body: createCatalogItemSchema }), createCatalogItem);
catalogRouter.post(
  '/import',
  validate({ body: importCatalogSchema }),
  importCatalog,
);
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
