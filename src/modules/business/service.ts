import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  BotStatusResponse,
  BusinessSettings,
  UpdateBotBody,
  UpdateBusinessBody,
} from '../../types/business.js';

const hourSelect = {
  id: true,
  weekday: true,
  opensAt: true,
  closesAt: true,
  breakStartsAt: true,
  breakEndsAt: true,
} as const;

const businessSelect = {
  id: true,
  name: true,
  timezone: true,
  evolutionInstanceName: true,
  isBotActive: true,
  welcomeMessage: true,
  bookingConfirmationNote: true,
  address: true,
  mapsUrl: true,
  paymentMethods: true,
  handoffTimeoutMinutes: true,
  cleanupMinutes: true,
  hours: {
    select: hourSelect,
    orderBy: { weekday: 'asc' as const },
  },
} as const;

export async function getBusinessService(
  businessId: string,
): Promise<BusinessSettings> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: businessSelect,
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  return business;
}

export async function updateBusinessService(
  businessId: string,
  input: UpdateBusinessBody,
): Promise<BusinessSettings> {
  const existing = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  const business = await prisma.$transaction(async (tx) => {
    if (input.hours !== undefined) {
      await tx.businessHour.deleteMany({ where: { businessId } });
      if (input.hours.length > 0) {
        await tx.businessHour.createMany({
          data: input.hours.map((hour) => ({
            businessId,
            weekday: hour.weekday,
            opensAt: hour.opensAt,
            closesAt: hour.closesAt,
            breakStartsAt: hour.breakStartsAt ?? null,
            breakEndsAt: hour.breakEndsAt ?? null,
          })),
        });
      }
    }

    return tx.business.update({
      where: { id: businessId },
      data: {
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.welcomeMessage !== undefined
          ? { welcomeMessage: input.welcomeMessage }
          : {}),
        ...(input.bookingConfirmationNote !== undefined
          ? { bookingConfirmationNote: input.bookingConfirmationNote }
          : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.mapsUrl !== undefined ? { mapsUrl: input.mapsUrl } : {}),
        ...(input.paymentMethods !== undefined
          ? { paymentMethods: input.paymentMethods }
          : {}),
        ...(input.handoffTimeoutMinutes !== undefined
          ? { handoffTimeoutMinutes: input.handoffTimeoutMinutes }
          : {}),
        ...(input.cleanupMinutes !== undefined
          ? { cleanupMinutes: input.cleanupMinutes }
          : {}),
      },
      select: businessSelect,
    });
  });

  logger.info({ businessId }, 'Negocio actualizado');
  return business;
}

export async function updateBotService(
  businessId: string,
  input: UpdateBotBody,
): Promise<BotStatusResponse> {
  const existing = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  const business = await prisma.business.update({
    where: { id: businessId },
    data: { isBotActive: input.isBotActive },
    select: {
      id: true,
      isBotActive: true,
    },
  });

  logger.info(
    { businessId, isBotActive: business.isBotActive },
    'Estado del bot actualizado',
  );

  return business;
}
