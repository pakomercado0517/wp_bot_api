import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type {
  CreateStaffBody,
  StaffIdParams,
  UpdateStaffBody,
} from '../../types/staff.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createStaffService,
  deleteStaffService,
  listStaffService,
  updateStaffService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const listStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await listStaffService(user.businessId);
    res.status(200).json(response);
  },
);

export const createStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as CreateStaffBody;
    const response = await createStaffService(user.businessId, body);
    res.status(201).json(response);
  },
);

export const updateStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as StaffIdParams;
    const body = req.body as UpdateStaffBody;
    const response = await updateStaffService(id, user.businessId, body);
    res.status(200).json(response);
  },
);

export const deleteStaff: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as StaffIdParams;
    await deleteStaffService(id, user.businessId);
    res.status(204).send();
  },
);
