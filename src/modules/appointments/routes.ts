import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import {
  appointmentBookQuerySchema,
  appointmentDayQuerySchema,
  appointmentIdParamsSchema,
} from '../../types/appointments.js';
import {
  cancelAppointment,
  listAppointmentBook,
  listAppointmentsByDay,
} from './controller.js';

export const appointmentsRouter: Router = Router();

appointmentsRouter.use(authenticate);

appointmentsRouter.get(
  '/',
  validate({ query: appointmentDayQuerySchema }),
  listAppointmentsByDay,
);
appointmentsRouter.get(
  '/book',
  validate({ query: appointmentBookQuerySchema }),
  listAppointmentBook,
);
appointmentsRouter.post(
  '/:id/cancel',
  validate({ params: appointmentIdParamsSchema }),
  cancelAppointment,
);
