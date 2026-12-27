import type { Request, RequestHandler, Response } from 'express';
import type { UpdateBotBody, UpdateBusinessBody } from '../../types/business.js';
import type { ImportCatalogBody } from '../../types/catalog.js';
import type { OperatorBusinessIdParams } from '../../types/operator.js';
import type { CreateStaffBody } from '../../types/staff.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { createRegistrationInviteService } from './invite.js';
import {
  createOperatorStaffService,
  getOperatorBusinessService,
  getOperatorWhatsappService,
  importOperatorCatalogService,
  listOperatorBusinessesService,
  listOperatorCatalogService,
  listOperatorStaffService,
  updateOperatorBotService,
  updateOperatorBusinessService,
} from './service.js';

export const createInvite: RequestHandler = asyncHandler(
  async (_req: Request, res: Response) => {
    const response = await createRegistrationInviteService();
    res.status(201).json(response);
  },
);

export const listBusinesses: RequestHandler = asyncHandler(
  async (_req: Request, res: Response) => {
    const response = await listOperatorBusinessesService();
    res.status(200).json(response);
  },
);

export const getBusiness: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await getOperatorBusinessService(businessId);
    res.status(200).json(response);
  },
);

export const updateBusiness: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as UpdateBusinessBody;
    const response = await updateOperatorBusinessService(businessId, body);
    res.status(200).json(response);
  },
);

export const updateBot: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as UpdateBotBody;
    const response = await updateOperatorBotService(businessId, body);
    res.status(200).json(response);
  },
);

export const listCatalog: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await listOperatorCatalogService(businessId);
    res.status(200).json(response);
  },
);

export const importCatalog: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as ImportCatalogBody;
    const response = await importOperatorCatalogService(businessId, body);
    res.status(201).json(response);
  },
);

export const listStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await listOperatorStaffService(businessId);
    res.status(200).json(response);
  },
);

export const createStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const body = req.body as CreateStaffBody;
    const response = await createOperatorStaffService(businessId, body);
    res.status(201).json(response);
  },
);

export const getWhatsapp: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const { businessId } = req.params as OperatorBusinessIdParams;
    const response = await getOperatorWhatsappService(businessId);
    res.status(200).json(response);
  },
);
