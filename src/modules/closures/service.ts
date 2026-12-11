import { DateTime } from 'luxon';
import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type { ClosureItem, CreateClosureBody } from '../../types/closures.js';
import {
  businessToday,
  calendarDateToDb,
  closureWindow,
  dbDateToCalendar,
  instantToBusinessDate,
} from './dates.js';

const closureSelect = {
  id: true,
  date: true,
  label: true,
} as const;

function toItem(row: {
  id: string;
  date: Date;
  label: string | null;
}): ClosureItem {
  const date = dbDateToCalendar(row.date);
  if (date === null) {
    throw new AppError('Fecha de cierre inválida', 500, 'INTERNAL_ERROR');
  }

  return {
    id: row.id,
    date,
    label: row.label,
  };
}

export async function listClosuresService(businessId: string): Promise<ClosureItem[]> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { timezone: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  const today = businessToday(business.timezone, DateTime.utc());
  if (today === null) {
    throw new AppError('Zona horaria inválida', 500, 'INTERNAL_ERROR');
  }

  const rows = await prisma.businessClosure.findMany({
    where: {
      businessId,
      date: { gte: calendarDateToDb(today) },
    },
    select: closureSelect,
    orderBy: { date: 'asc' },
  });

  return rows.map(toItem);
}

export async function createClosureService(
  businessId: string,
  input: CreateClosureBody,
): Promise<ClosureItem> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { timezone: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  const today = businessToday(business.timezone, DateTime.utc());
  if (today === null) {
    throw new AppError('Zona horaria inválida', 500, 'INTERNAL_ERROR');
  }

  if (input.date < today) {
    throw new AppError('La fecha debe ser hoy o futura', 400, 'VALIDATION_ERROR');
  }

  const label =
    input.label === undefined || input.label.length === 0 ? null : input.label;

  try {
    const row = await prisma.businessClosure.create({
      data: {
        businessId,
        date: calendarDateToDb(input.date),
        label,
      },
      select: closureSelect,
    });

    logger.info({ businessId, closureId: row.id }, 'Día cerrado');
    return toItem(row);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Esa fecha ya está cerrada', 409, 'CLOSURE_DATE_TAKEN');
    }
    throw err;
  }
}

export async function deleteClosureService(
  closureId: string,
  businessId: string,
): Promise<void> {
  const existing = await prisma.businessClosure.findFirst({
    where: { id: closureId, businessId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Día cerrado no encontrado', 404, 'CLOSURE_NOT_FOUND');
  }

  await prisma.businessClosure.delete({ where: { id: existing.id } });
  logger.info({ businessId, closureId }, 'Día reabierto');
}

export async function listClosuresInWindow(
  businessId: string,
  timezone: string,
  now: DateTime,
  dayCount: number,
): Promise<ClosureItem[]> {
  const window = closureWindow(timezone, now, dayCount);
  if (window === null) {
    return [];
  }

  const rows = await prisma.businessClosure.findMany({
    where: {
      businessId,
      date: { gte: window.from, lt: window.until },
    },
    select: closureSelect,
    orderBy: { date: 'asc' },
  });

  return rows.map(toItem);
}

export async function isInstantOnClosure(
  db: Prisma.TransactionClient,
  businessId: string,
  startsAt: Date,
  timezone: string,
): Promise<boolean> {
  const date = instantToBusinessDate(startsAt, timezone);
  if (date === null) {
    return true;
  }

  const row = await db.businessClosure.findFirst({
    where: { businessId, date: calendarDateToDb(date) },
    select: { id: true },
  });

  return row !== null;
}
