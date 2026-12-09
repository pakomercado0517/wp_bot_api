import { z } from 'zod';

export const staffIdParamsSchema = z.object({
  id: z.string().min(1),
});

export type StaffIdParams = z.infer<typeof staffIdParamsSchema>;

export const createStaffSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio'),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export type CreateStaffBody = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = z
  .object({
    name: z.string().min(1, 'El nombre es obligatorio').optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.isActive !== undefined ||
      value.sortOrder !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar' },
  );

export type UpdateStaffBody = z.infer<typeof updateStaffSchema>;

export type StaffMember = {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};
