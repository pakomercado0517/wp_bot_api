import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type { ClosureIdParams, CreateClosureBody } from '../../types/closures.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  createClosureService,
  deleteClosureService,
  listClosuresService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const listClosures: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const response = await listClosuresService(user.businessId);
    res.status(200).json(response);
  },
);

export const createClosure: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const body = req.body as CreateClosureBody;
    const response = await createClosureService(user.businessId, body);
    res.status(201).json(response);
  },
);

export const deleteClosure: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as ClosureIdParams;
    await deleteClosureService(id, user.businessId);
    res.status(204).send();
  },
);
