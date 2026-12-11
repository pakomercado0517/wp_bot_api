import { DateTime } from 'luxon';
import { z } from 'zod';

export const closureIdParamsSchema = z.object({
  id: z.string().min(1),
});

export type ClosureIdParams = z.infer<typeof closureIdParamsSchema>;

export const createClosureSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa YYYY-MM-DD')
    .refine((value) => DateTime.fromISO(value, { zone: 'utc' }).isValid, 'Fecha inválida'),
  label: z.string().trim().max(80).optional(),
});

export type CreateClosureBody = z.infer<typeof createClosureSchema>;

export type ClosureItem = {
  id: string;
  date: string;
  label: string | null;
};
