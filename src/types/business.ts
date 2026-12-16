import { IANAZone } from 'luxon';
import { z } from 'zod';

const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm inválido');

export const businessHourSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    opensAt: timeOfDaySchema,
    closesAt: timeOfDaySchema,
    breakStartsAt: timeOfDaySchema.nullable().optional(),
    breakEndsAt: timeOfDaySchema.nullable().optional(),
  })
  .superRefine((hour, ctx) => {
    const breakStartsAt = hour.breakStartsAt ?? null;
    const breakEndsAt = hour.breakEndsAt ?? null;

    if (breakStartsAt === null && breakEndsAt === null) {
      return;
    }

    if (breakStartsAt === null || breakEndsAt === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'La hora de comida requiere inicio y fin',
        path: breakStartsAt === null ? ['breakStartsAt'] : ['breakEndsAt'],
      });
      return;
    }

    if (
      !(
        hour.opensAt < breakStartsAt &&
        breakStartsAt < breakEndsAt &&
        breakEndsAt < hour.closesAt
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'La comida debe quedar dentro del horario de apertura',
        path: ['breakStartsAt'],
      });
    }
  });

export type BusinessHourInput = z.infer<typeof businessHourSchema>;

export const updateBusinessSchema = z
  .object({
    timezone: z
      .string()
      .min(1, 'La zona horaria no puede estar vacía')
      .refine((tz) => IANAZone.isValidZone(tz), 'Zona horaria IANA inválida')
      .optional(),
    welcomeMessage: z.string().trim().min(1).max(240).optional(),
    bookingConfirmationNote: z.string().trim().max(160).optional(),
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
    handoffTimeoutMinutes: z
      .number()
      .int()
      .min(30, 'El plazo debe estar entre 30 y 60 minutos')
      .max(60, 'El plazo debe estar entre 30 y 60 minutos')
      .optional(),
    cleanupMinutes: z
      .number()
      .int()
      .min(0, 'El margen debe estar entre 0 y 120 minutos')
      .max(120, 'El margen debe estar entre 0 y 120 minutos')
      .optional(),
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
      value.bookingConfirmationNote !== undefined ||
      value.address !== undefined ||
      value.mapsUrl !== undefined ||
      value.paymentMethods !== undefined ||
      value.handoffTimeoutMinutes !== undefined ||
      value.cleanupMinutes !== undefined ||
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
  breakStartsAt: string | null;
  breakEndsAt: string | null;
};

export type BusinessSettings = {
  id: string;
  name: string;
  timezone: string;
  evolutionInstanceName: string;
  isBotActive: boolean;
  welcomeMessage: string;
  bookingConfirmationNote: string;
  address: string;
  mapsUrl: string;
  paymentMethods: string;
  handoffTimeoutMinutes: number;
  cleanupMinutes: number;
  hours: BusinessHourItem[];
};

export type BotStatusResponse = {
  id: string;
  isBotActive: boolean;
};
