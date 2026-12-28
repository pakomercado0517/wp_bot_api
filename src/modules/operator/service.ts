import { DateTime } from 'luxon';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';
import { getBillingStatus } from '../billing/access.js';
import {
  getBusinessService,
  updateBotService,
  updateBusinessService,
} from '../business/service.js';
import {
  importCatalogService,
  listCatalogService,
} from '../catalog/service.js';
import { createStaffService, listStaffService } from '../staff/service.js';
import { getWhatsappStatusService } from '../whatsapp/service.js';
import type { UpdateBotBody, UpdateBusinessBody, BusinessSettings, BotStatusResponse } from '../../types/business.js';
import type { CatalogItem, ImportCatalogBody } from '../../types/catalog.js';
import type { OperatorBusinessListItem } from '../../types/operator.js';
import type { CreateStaffBody, StaffMember } from '../../types/staff.js';
import type { WhatsappConnectionResponse } from '../../types/whatsapp.js';

export async function requireOperatorBusiness(businessId: string): Promise<void> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }
}

export async function listOperatorBusinessesService(): Promise<OperatorBusinessListItem[]> {
  const businesses = await prisma.business.findMany({
    select: {
      id: true,
      name: true,
      createdAt: true,
      isBotActive: true,
      billingExempt: true,
      paidUntil: true,
      users: {
        where: { role: 'OWNER' },
        select: { email: true },
        take: 1,
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = DateTime.utc();

  return businesses.map((business) => ({
    id: business.id,
    name: business.name,
    ownerEmail: business.users[0]?.email ?? '',
    createdAt: business.createdAt,
    isBotActive: business.isBotActive,
    billingStatus: getBillingStatus(business, now),
    paidUntil: business.paidUntil,
  }));
}

export async function getOperatorBusinessService(
  businessId: string,
): Promise<BusinessSettings> {
  await requireOperatorBusiness(businessId);
  return getBusinessService(businessId);
}

export async function updateOperatorBusinessService(
  businessId: string,
  input: UpdateBusinessBody,
): Promise<BusinessSettings> {
  await requireOperatorBusiness(businessId);
  return updateBusinessService(businessId, input);
}

export async function updateOperatorBotService(
  businessId: string,
  input: UpdateBotBody,
): Promise<BotStatusResponse> {
  await requireOperatorBusiness(businessId);
  return updateBotService(businessId, input);
}

export async function listOperatorCatalogService(
  businessId: string,
): Promise<CatalogItem[]> {
  await requireOperatorBusiness(businessId);
  return listCatalogService(businessId);
}

export async function importOperatorCatalogService(
  businessId: string,
  input: ImportCatalogBody,
): Promise<CatalogItem[]> {
  await requireOperatorBusiness(businessId);
  return importCatalogService(businessId, input);
}

export async function listOperatorStaffService(
  businessId: string,
): Promise<StaffMember[]> {
  await requireOperatorBusiness(businessId);
  return listStaffService(businessId);
}

export async function createOperatorStaffService(
  businessId: string,
  input: CreateStaffBody,
): Promise<StaffMember> {
  await requireOperatorBusiness(businessId);
  return createStaffService(businessId, input);
}

export async function getOperatorWhatsappService(
  businessId: string,
): Promise<WhatsappConnectionResponse> {
  await requireOperatorBusiness(businessId);
  return getWhatsappStatusService(businessId);
}
