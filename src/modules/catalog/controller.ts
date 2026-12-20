import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type {
  CatalogIdParams,
  CreateCatalogItemBody,
  ImportCatalogBody,
  UpdateCatalogItemBody,
} from '../../types/catalog.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createCatalogItemService,
  deleteCatalogItemService,
  getCatalogItemService,
  importCatalogService,
  listCatalogService,
  updateCatalogItemService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const listCatalog: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await listCatalogService(user.businessId);
    res.status(200).json(response);
  },
);

export const getCatalogItem: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as CatalogIdParams;
    const response = await getCatalogItemService(id, user.businessId);
    res.status(200).json(response);
  },
);

export const createCatalogItem: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as CreateCatalogItemBody;
    const response = await createCatalogItemService(user.businessId, body);
    res.status(201).json(response);
  },
);

export const importCatalog: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as ImportCatalogBody;
    const response = await importCatalogService(user.businessId, body);
    res.status(201).json(response);
  },
);

export const updateCatalogItem: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as CatalogIdParams;
    const body = req.body as UpdateCatalogItemBody;
    const response = await updateCatalogItemService(id, user.businessId, body);
    res.status(200).json(response);
  },
);

export const deleteCatalogItem: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as CatalogIdParams;
    await deleteCatalogItemService(id, user.businessId);
    res.status(204).send();
  },
);
