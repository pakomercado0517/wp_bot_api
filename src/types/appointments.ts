import { z } from 'zod';
import type { AppointmentStatus } from '../generated/prisma/client.js';

const wallDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD');

export const appointmentDayQuerySchema = z.object({
  date: wallDateSchema,
});

export type AppointmentDayQuery = z.infer<typeof appointmentDayQuerySchema>;

export const appointmentBookQuerySchema = z.object({
  from: wallDateSchema,
  to: wallDateSchema,
  staffId: z.string().min(1).optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED']).optional(),
});

export type AppointmentBookQuery = z.infer<typeof appointmentBookQuerySchema>;

export const appointmentIdParamsSchema = z.object({
  id: z.string().min(1),
});

export type AppointmentIdParams = z.infer<typeof appointmentIdParamsSchema>;

export type AppointmentDayItem = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  staff: {
    id: string;
    name: string;
  };
  service: {
    id: string;
    name: string;
  };
  customer: {
    id: string;
    name: string | null;
    phoneNumber: string;
  };
};

export type AppointmentDayResponse = {
  date: string;
  appointments: AppointmentDayItem[];
};

export type AppointmentBookItem = AppointmentDayItem & {
  createdAt: string;
};

export type AppointmentBookResponse = {
  from: string;
  to: string;
  appointments: AppointmentBookItem[];
};

export type CustomerAppointmentMutationResult =
  | { ok: true }
  | { ok: false; reason: 'NOT_ACTIVE' | 'SLOT_TAKEN' };
