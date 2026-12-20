import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  CatalogItem,
  CreateCatalogItemBody,
  ImportCatalogBody,
  UpdateCatalogItemBody,
} from '../../types/catalog.js';

const catalogSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  currency: true,
  durationMinutes: true,
  isAvailable: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

type CatalogRow = {
  id: string;
  name: string;
  description: string | null;
  price: Prisma.Decimal;
  currency: string;
  durationMinutes: number;
  isAvailable: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

function toCatalogItem(row: CatalogRow): CatalogItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price.toFixed(2),
    currency: row.currency,
    durationMinutes: row.durationMinutes,
    isAvailable: row.isAvailable,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function findOwnedCatalogItem(itemId: string, businessId: string) {
  const item = await prisma.productService.findFirst({
    where: { id: itemId, businessId },
    select: catalogSelect,
  });

  if (!item) {
    throw new AppError('Ítem de catálogo no encontrado', 404, 'CATALOG_ITEM_NOT_FOUND');
  }

  return item;
}

export async function listCatalogService(businessId: string): Promise<CatalogItem[]> {
  const items = await prisma.productService.findMany({
    where: { businessId },
    select: catalogSelect,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  return items.map(toCatalogItem);
}

export async function getCatalogItemService(
  itemId: string,
  businessId: string,
): Promise<CatalogItem> {
  const item = await findOwnedCatalogItem(itemId, businessId);
  return toCatalogItem(item);
}

export async function createCatalogItemService(
  businessId: string,
  input: CreateCatalogItemBody,
): Promise<CatalogItem> {
  const item = await prisma.productService.create({
    data: {
      businessId,
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      durationMinutes: input.durationMinutes,
      ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
    select: catalogSelect,
  });

  logger.info({ businessId, catalogItemId: item.id }, 'Ítem de catálogo creado');
  return toCatalogItem(item);
}

export async function importCatalogService(
  businessId: string,
  input: ImportCatalogBody,
): Promise<CatalogItem[]> {
  const items = await prisma.$transaction(async (tx) => {
    const created: CatalogRow[] = [];

    for (const item of input.items) {
      const row = await tx.productService.create({
        data: {
          businessId,
          name: item.name,
          description: item.description ?? null,
          price: item.price,
          ...(item.currency !== undefined ? { currency: item.currency } : {}),
          durationMinutes: item.durationMinutes,
          ...(item.isAvailable !== undefined ? { isAvailable: item.isAvailable } : {}),
          ...(item.sortOrder !== undefined ? { sortOrder: item.sortOrder } : {}),
        },
        select: catalogSelect,
      });
      created.push(row);
    }

    return created;
  });

  logger.info({ businessId, count: items.length }, 'Catálogo importado');
  return items.map(toCatalogItem);
}

export async function updateCatalogItemService(
  itemId: string,
  businessId: string,
  input: UpdateCatalogItemBody,
): Promise<CatalogItem> {
  await findOwnedCatalogItem(itemId, businessId);

  const item = await prisma.productService.update({
    where: { id: itemId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.price !== undefined ? { price: input.price } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.durationMinutes !== undefined
        ? { durationMinutes: input.durationMinutes }
        : {}),
      ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
    select: catalogSelect,
  });

  logger.info({ businessId, catalogItemId: item.id }, 'Ítem de catálogo actualizado');
  return toCatalogItem(item);
}

export async function deleteCatalogItemService(
  itemId: string,
  businessId: string,
): Promise<void> {
  await findOwnedCatalogItem(itemId, businessId);

  try {
    await prisma.productService.delete({
      where: { id: itemId },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2003'
    ) {
      throw new AppError(
        'No se puede eliminar el ítem porque tiene citas asociadas',
        409,
        'CATALOG_ITEM_IN_USE',
      );
    }
    throw err;
  }

  logger.info({ businessId, catalogItemId: itemId }, 'Ítem de catálogo eliminado');
}
