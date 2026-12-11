import { DateTime } from 'luxon';
import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import { isInstantOnClosure } from '../closures/service.js';
import type {
  AppointmentBookItem,
  AppointmentBookQuery,
  AppointmentBookResponse,
  AppointmentDayItem,
  AppointmentDayQuery,
  AppointmentDayResponse,
  CustomerAppointmentMutationResult,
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

function rangesOverlap(
  start: Date,
  end: Date,
  appointments: Array<{ startsAt: Date; endsAt: Date }>,
): boolean {
  const startMs = start.getTime();
  const endMs = end.getTime();
  return appointments.some((appointment) => {
    return startMs < appointment.endsAt.getTime() && endMs > appointment.startsAt.getTime();
  });
}

const activeStatuses = ['PENDING', 'CONFIRMED'] as Array<'PENDING' | 'CONFIRMED'>;

export async function cancelCustomerAppointment(input: {
  businessId: string;
  customerId: string;
  appointmentId: string;
  now: Date;
}): Promise<CustomerAppointmentMutationResult> {
  const updated = await prisma.appointment.updateMany({
    where: {
      id: input.appointmentId,
      businessId: input.businessId,
      customerId: input.customerId,
      status: { in: ['PENDING', 'CONFIRMED'] },
      startsAt: { gt: input.now },
    },
    data: { status: 'CANCELLED' },
  });

  if (updated.count === 0) {
    return { ok: false, reason: 'NOT_ACTIVE' };
  }

  logger.info(
    { businessId: input.businessId, appointmentId: input.appointmentId },
    'Cita cancelada por el cliente',
  );
  return { ok: true };
}

export async function confirmCustomerAppointment(input: {
  businessId: string;
  customerId: string;
  appointmentId: string;
  now: Date;
}): Promise<CustomerAppointmentMutationResult> {
  const updated = await prisma.appointment.updateMany({
    where: {
      id: input.appointmentId,
      businessId: input.businessId,
      customerId: input.customerId,
      status: { in: ['PENDING', 'CONFIRMED'] },
      startsAt: { gt: input.now },
    },
    data: { status: 'CONFIRMED' },
  });

  if (updated.count === 0) {
    return { ok: false, reason: 'NOT_ACTIVE' };
  }

  logger.info(
    { businessId: input.businessId, appointmentId: input.appointmentId },
    'Cita confirmada por el cliente',
  );
  return { ok: true };
}

export async function rescheduleCustomerAppointment(input: {
  businessId: string;
  customerId: string;
  appointmentId: string;
  startsAt: Date;
  endsAt: Date;
  staffId?: string;
  assignAnyStaff: boolean;
  now: Date;
}): Promise<CustomerAppointmentMutationResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.appointment.findFirst({
        where: {
          id: input.appointmentId,
          businessId: input.businessId,
          customerId: input.customerId,
          status: { in: ['PENDING', 'CONFIRMED'] },
          startsAt: { gt: input.now },
        },
        select: { id: true, staffId: true, startsAt: true },
      });

      if (!existing) {
        return { ok: false, reason: 'NOT_ACTIVE' };
      }

      const assignAny = input.assignAnyStaff;
      if (!assignAny && input.staffId === undefined) {
        return { ok: false, reason: 'SLOT_TAKEN' };
      }

      if (
        !assignAny &&
        input.staffId === existing.staffId &&
        input.startsAt.getTime() === existing.startsAt.getTime()
      ) {
        return { ok: true };
      }

      const business = await tx.business.findUnique({
        where: { id: input.businessId },
        select: { timezone: true },
      });
      if (!business) {
        return { ok: false, reason: 'NOT_ACTIVE' };
      }
      if (
        await isInstantOnClosure(
          tx,
          input.businessId,
          input.startsAt,
          business.timezone,
        )
      ) {
        return { ok: false, reason: 'SLOT_TAKEN' };
      }

      const candidates = await tx.staff.findMany({
        where: {
          businessId: input.businessId,
          isActive: true,
          ...(assignAny ? {} : { id: input.staffId }),
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true },
      });

      const busy =
        candidates.length === 0
          ? []
          : await tx.appointment.findMany({
              where: {
                businessId: input.businessId,
                id: { not: existing.id },
                staffId: { in: candidates.map((person) => person.id) },
                status: { in: ['PENDING', 'CONFIRMED'] },
                startsAt: { lt: input.endsAt },
                endsAt: { gt: input.startsAt },
              },
              select: { staffId: true, startsAt: true, endsAt: true },
            });

      const chosen = candidates.find((person) => {
        const own = busy.filter((appointment) => appointment.staffId === person.id);
        return !rangesOverlap(input.startsAt, input.endsAt, own);
      });

      if (!chosen) {
        return { ok: false, reason: 'SLOT_TAKEN' };
      }

      const updated = await tx.appointment.updateMany({
        where: {
          id: existing.id,
          businessId: input.businessId,
          customerId: input.customerId,
          status: { in: activeStatuses },
        },
        data: {
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          staffId: chosen.id,
          reminder24hSentAt: null,
          reminder2hSentAt: null,
        },
      });

      if (updated.count === 0) {
        return { ok: false, reason: 'NOT_ACTIVE' };
      }

      logger.info(
        { businessId: input.businessId, appointmentId: existing.id },
        'Cita reagendada por el cliente',
      );
      return { ok: true };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      logger.warn(
        { businessId: input.businessId, appointmentId: input.appointmentId },
        'Conflicto de horario al reagendar',
      );
      return { ok: false, reason: 'SLOT_TAKEN' };
    }
    throw err;
  }
}
