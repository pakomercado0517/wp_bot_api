import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import type {
  AppointmentBookQuery,
  AppointmentDayQuery,
  AppointmentIdParams,
} from '../../types/appointments.js';
import { asyncHandler } from '../../utils/async-handler.js';
import {
  cancelAppointmentService,
  listAppointmentBookService,
  listAppointmentsByDayService,
} from './service.js';

function requireUser(req: Request) {
  const user = req.user;
  if (!user) {
    throw new AppError('No autenticado', 401, 'UNAUTHORIZED');
  }
  return user;
}

export const listAppointmentsByDay: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const query = req.query as AppointmentDayQuery;
    const response = await listAppointmentsByDayService(user.businessId, query);
    res.status(200).json(response);
  },
);

export const listAppointmentBook: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const query = req.query as AppointmentBookQuery;
    const response = await listAppointmentBookService(user.businessId, query);
    res.status(200).json(response);
  },
);

export const cancelAppointment: RequestHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { id } = req.params as AppointmentIdParams;
    const response = await cancelAppointmentService(id, user.businessId);
    res.status(200).json(response);
  },
);
