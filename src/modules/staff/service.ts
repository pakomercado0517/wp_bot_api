import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  CreateStaffBody,
  StaffMember,
  UpdateStaffBody,
} from '../../types/staff.js';

const staffSelect = {
  id: true,
  name: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

async function findOwnedStaff(staffId: string, businessId: string) {
  const member = await prisma.staff.findFirst({
    where: { id: staffId, businessId },
    select: staffSelect,
  });

  if (!member) {
    throw new AppError('Persona no encontrada', 404, 'STAFF_NOT_FOUND');
  }

  return member;
}

export async function listStaffService(businessId: string): Promise<StaffMember[]> {
  return prisma.staff.findMany({
    where: { businessId },
    select: staffSelect,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function createStaffService(
  businessId: string,
  input: CreateStaffBody,
): Promise<StaffMember> {
  const member = await prisma.staff.create({
    data: {
      businessId,
      name: input.name,
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
    select: staffSelect,
  });

  logger.info({ businessId, staffId: member.id }, 'Persona de atención creada');
  return member;
}

export async function updateStaffService(
  staffId: string,
  businessId: string,
  input: UpdateStaffBody,
): Promise<StaffMember> {
  await findOwnedStaff(staffId, businessId);

  const member = await prisma.staff.update({
    where: { id: staffId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
    select: staffSelect,
  });

  logger.info({ businessId, staffId: member.id }, 'Persona de atención actualizada');
  return member;
}

export async function deleteStaffService(
  staffId: string,
  businessId: string,
): Promise<void> {
  await findOwnedStaff(staffId, businessId);

  try {
    await prisma.staff.delete({
      where: { id: staffId },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2003'
    ) {
      throw new AppError(
        'No se puede eliminar porque tiene citas asociadas',
        409,
        'STAFF_IN_USE',
      );
    }
    throw err;
  }

  logger.info({ businessId, staffId }, 'Persona de atención eliminada');
}
