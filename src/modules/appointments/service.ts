import { DateTime } from 'luxon';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  AppointmentBookItem,
  AppointmentBookQuery,
  AppointmentBookResponse,
  AppointmentDayItem,
  AppointmentDayQuery,
  AppointmentDayResponse,
} from '../../types/appointments.js';

const MAX_BOOK_DAYS = 92;

const appointmentRowSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  createdAt: true,
  staff: {
    select: {
      id: true,
      name: true,
      sortOrder: true,
    },
  },
  productService: {
    select: {
      id: true,
      name: true,
    },
  },
  customer: {
    select: {
      id: true,
      name: true,
      phoneNumber: true,
    },
  },
} as const;

type AppointmentRow = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentDayItem['status'];
  createdAt: Date;
  staff: {
    id: string;
    name: string;
    sortOrder: number;
  };
  productService: {
    id: string;
    name: string;
  };
  customer: {
    id: string;
    name: string | null;
    phoneNumber: string;
  };
};

function toUtcIso(value: Date): string {
  const iso = DateTime.fromJSDate(value, { zone: 'utc' }).toUTC().toISO();
  if (iso === null) {
    throw new AppError('Fecha de cita inválida', 500, 'INTERNAL_ERROR');
  }
  return iso;
}

function compareAppointments(left: AppointmentRow, right: AppointmentRow): number {
  const byStart = left.startsAt.getTime() - right.startsAt.getTime();
  if (byStart !== 0) {
    return byStart;
  }
  const byOrder = left.staff.sortOrder - right.staff.sortOrder;
  if (byOrder !== 0) {
    return byOrder;
  }
  return left.staff.name.localeCompare(right.staff.name);
}

function toAppointmentItem(row: AppointmentRow): AppointmentDayItem {
  return {
    id: row.id,
    startsAt: toUtcIso(row.startsAt),
    endsAt: toUtcIso(row.endsAt),
    status: row.status,
    staff: {
      id: row.staff.id,
      name: row.staff.name,
    },
    service: {
      id: row.productService.id,
      name: row.productService.name,
    },
    customer: {
      id: row.customer.id,
      name: row.customer.name,
      phoneNumber: row.customer.phoneNumber,
    },
  };
}

function toBookItem(row: AppointmentRow): AppointmentBookItem {
  return {
    ...toAppointmentItem(row),
    createdAt: toUtcIso(row.createdAt),
  };
}

async function businessTimezone(businessId: string): Promise<string> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { timezone: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  return business.timezone;
}

function wallDate(value: string, zone: string): DateTime {
  const day = DateTime.fromISO(value, { zone });
  if (!day.isValid || day.toISODate() !== value) {
    throw new AppError('Fecha inválida', 400, 'VALIDATION_ERROR');
  }
  return day.startOf('day');
}

export async function listAppointmentsByDayService(
  businessId: string,
  query: AppointmentDayQuery,
): Promise<AppointmentDayResponse> {
  const zone = await businessTimezone(businessId);
  const day = wallDate(query.date, zone);
  const start = day.toUTC();
  const end = start.plus({ days: 1 });

  const rows = await prisma.appointment.findMany({
    where: {
      businessId,
      startsAt: {
        gte: start.toJSDate(),
        lt: end.toJSDate(),
      },
    },
    select: appointmentRowSelect,
  });

  return {
    date: query.date,
    appointments: rows.sort(compareAppointments).map(toAppointmentItem),
  };
}

export async function listAppointmentBookService(
  businessId: string,
  query: AppointmentBookQuery,
): Promise<AppointmentBookResponse> {
  const zone = await businessTimezone(businessId);
  const from = wallDate(query.from, zone);
  const to = wallDate(query.to, zone);

  if (from > to) {
    throw new AppError('Rango de fechas inválido', 400, 'VALIDATION_ERROR');
  }

  const inclusiveDays = Math.round(to.diff(from, 'days').days) + 1;
  if (inclusiveDays > MAX_BOOK_DAYS) {
    throw new AppError('Rango de fechas inválido', 400, 'VALIDATION_ERROR');
  }

  if (query.staffId !== undefined) {
    const staff = await prisma.staff.findFirst({
      where: { id: query.staffId, businessId },
      select: { id: true },
    });
    if (!staff) {
      throw new AppError('Persona no encontrada', 404, 'STAFF_NOT_FOUND');
    }
  }

  const rows = await prisma.appointment.findMany({
    where: {
      businessId,
      startsAt: {
        gte: from.toUTC().toJSDate(),
        lt: to.plus({ days: 1 }).toUTC().toJSDate(),
      },
      ...(query.staffId !== undefined ? { staffId: query.staffId } : {}),
      ...(query.status !== undefined ? { status: query.status } : {}),
    },
    select: appointmentRowSelect,
  });

  return {
    from: query.from,
    to: query.to,
    appointments: rows.sort(compareAppointments).map(toBookItem),
  };
}

export async function cancelAppointmentService(
  appointmentId: string,
  businessId: string,
): Promise<AppointmentBookItem> {
  const existing = await prisma.appointment.findFirst({
    where: { id: appointmentId, businessId },
    select: appointmentRowSelect,
  });

  if (!existing) {
    throw new AppError('Cita no encontrada', 404, 'APPOINTMENT_NOT_FOUND');
  }

  if (existing.status === 'CANCELLED') {
    return toBookItem(existing);
  }

  const updated = await prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: 'CANCELLED' },
    select: appointmentRowSelect,
  });

  logger.info({ businessId, appointmentId }, 'Cita cancelada desde el panel');
  return toBookItem(updated);
}
