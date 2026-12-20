import { z } from 'zod';

export const catalogIdParamsSchema = z.object({
  id: z.string().min(1),
});

export type CatalogIdParams = z.infer<typeof catalogIdParamsSchema>;

export const createCatalogItemSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1).nullable().optional(),
  price: z.number().positive(),
  currency: z.string().min(1).optional(),
  durationMinutes: z.number().int().positive(),
  isAvailable: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export type CreateCatalogItemBody = z.infer<typeof createCatalogItemSchema>;

export const importCatalogSchema = z.object({
  items: z
    .array(createCatalogItemSchema)
    .min(1, 'Debes enviar al menos un servicio')
    .max(100, 'Puedes importar como máximo 100 servicios'),
});

export type ImportCatalogBody = z.infer<typeof importCatalogSchema>;

export const updateCatalogItemSchema = z
  .object({
    name: z.string().min(1).optional(),
    description: z.string().min(1).nullable().optional(),
    price: z.number().positive().optional(),
    currency: z.string().min(1).optional(),
    durationMinutes: z.number().int().positive().optional(),
    isAvailable: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.price !== undefined ||
      value.currency !== undefined ||
      value.durationMinutes !== undefined ||
      value.isAvailable !== undefined ||
      value.sortOrder !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar' },
  );

export type UpdateCatalogItemBody = z.infer<typeof updateCatalogItemSchema>;

export type CatalogItem = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  durationMinutes: number;
  isAvailable: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};
