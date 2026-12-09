import { IANAZone } from 'luxon';
import { z } from 'zod';

const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm inválido');

export const businessHourSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  opensAt: timeOfDaySchema,
  closesAt: timeOfDaySchema,
});

export type BusinessHourInput = z.infer<typeof businessHourSchema>;

export const updateBusinessSchema = z
  .object({
    timezone: z
      .string()
      .min(1, 'La zona horaria no puede estar vacía')
      .refine((tz) => IANAZone.isValidZone(tz), 'Zona horaria IANA inválida')
      .optional(),
    welcomeMessage: z.string().min(1).optional(),
    address: z
      .string()
      .nullable()
      .optional()
      .transform((val) => (val === null ? '' : val)),
    mapsUrl: z
      .union([z.string().url('URL de mapa inválida'), z.literal(''), z.null()])
      .optional()
      .transform((val) => (val === null ? '' : val)),
    paymentMethods: z.string().min(1).optional(),
    hours: z
      .array(businessHourSchema)
      .superRefine((hours, ctx) => {
        const weekdays = new Set<number>();
        for (const [index, hour] of hours.entries()) {
          if (weekdays.has(hour.weekday)) {
            ctx.addIssue({
              code: 'custom',
              message: 'weekday duplicado',
              path: [index, 'weekday'],
            });
          }
          weekdays.add(hour.weekday);
        }
      })
      .optional(),
  })
  .refine(
    (value) =>
      value.timezone !== undefined ||
      value.welcomeMessage !== undefined ||
      value.address !== undefined ||
      value.mapsUrl !== undefined ||
      value.paymentMethods !== undefined ||
      value.hours !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar' },
  );

export type UpdateBusinessBody = z.infer<typeof updateBusinessSchema>;

export const updateBotSchema = z.object({
  isBotActive: z.boolean(),
});

export type UpdateBotBody = z.infer<typeof updateBotSchema>;

export type BusinessHourItem = {
  id: string;
  weekday: number;
  opensAt: string;
  closesAt: string;
};

export type BusinessSettings = {
  id: string;
  name: string;
  timezone: string;
  evolutionInstanceName: string;
  isBotActive: boolean;
  welcomeMessage: string;
  address: string;
  mapsUrl: string;
  paymentMethods: string;
  handoffTimeoutMinutes: number;
  hours: BusinessHourItem[];
};

export type BotStatusResponse = {
  id: string;
  isBotActive: boolean;
};
