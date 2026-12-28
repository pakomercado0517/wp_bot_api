import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv();

/** Default de desarrollo. En production hay que fijar la URL pública del panel. */
export const DEFAULT_PANEL_URL = 'http://localhost:5173';

const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    WEBHOOK_SECRET: z.string().min(16, 'WEBHOOK_SECRET must be at least 16 characters'),
    /** Header X-Operator-Key de las rutas /api/operator. No va en el frontend. */
    OPERATOR_ACCESS_KEY: z
      .string()
      .min(32, 'OPERATOR_ACCESS_KEY must be at least 32 characters'),
    EVOLUTION_API_URL: z.string().url('EVOLUTION_API_URL must be a valid URL'),
    EVOLUTION_API_KEY: z.string().min(1, 'EVOLUTION_API_KEY is required'),
    /** Canal que procesa mensajes. `evolution` deja Meta en silencio y al revés. */
    WHATSAPP_PROVIDER: z.enum(['meta', 'evolution']).default('evolution'),
    WHATSAPP_APP_ID: z.string().min(1).optional(),
    WHATSAPP_APP_SECRET: z.string().min(1).optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
    /** Id de la cuenta de WhatsApp en Meta (WABA), no el id del negocio en la base. */
    WHATSAPP_BUSINESS_ID: z.string().min(1).optional(),
    WHATSAPP_GRAPH_API_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/, 'WHATSAPP_GRAPH_API_VERSION must look like v25.0')
      .optional(),
    WHATSAPP_VERIFY_TOKEN: z
      .string()
      .min(16, 'WHATSAPP_VERIFY_TOKEN must be at least 16 characters')
      .optional(),
    PANEL_ORIGIN: z.string().url('PANEL_ORIGIN must be a valid URL').optional(),
    /** URL pública del panel. Los enlaces de los correos apuntan aquí, no al API. */
    PANEL_URL: z.string().url('PANEL_URL must be a valid URL').default(DEFAULT_PANEL_URL),
    /** Clave de la API transaccional de Brevo. Va en el header `api-key`. */
    BREVO_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.string().email().optional(),
    BREVO_SENDER_NAME: z.string().min(1).optional(),
    /** Saltos de proxy de confianza, `true`/`false`, o lista de IPs. Vacío = no confiar. */
    TRUST_PROXY: z.string().min(1).optional(),
    /** Origen público del API. Evolution llama ahí el webhook; los correos cargan el logo desde aquí. */
    API_PUBLIC_URL: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().url('API_PUBLIC_URL must be a valid URL').optional(),
    ),
    /** Cuenta a la que los negocios transfieren su pago. Las tres o ninguna. */
    BILLING_TRANSFER_BENEFICIARY: optionalText,
    BILLING_TRANSFER_BANK: optionalText,
    BILLING_TRANSFER_CLABE: optionalText.refine(
      (value) => value === undefined || /^\d{18}$/.test(value),
      'BILLING_TRANSFER_CLABE must have 18 digits',
    ),
  })
  .superRefine((data, ctx) => {
    if (data.WHATSAPP_PROVIDER === 'meta') {
      const required: Array<[string, string | undefined]> = [
        ['WHATSAPP_APP_ID', data.WHATSAPP_APP_ID],
        ['WHATSAPP_APP_SECRET', data.WHATSAPP_APP_SECRET],
        ['WHATSAPP_ACCESS_TOKEN', data.WHATSAPP_ACCESS_TOKEN],
        ['WHATSAPP_PHONE_NUMBER_ID', data.WHATSAPP_PHONE_NUMBER_ID],
        ['WHATSAPP_BUSINESS_ID', data.WHATSAPP_BUSINESS_ID],
        ['WHATSAPP_GRAPH_API_VERSION', data.WHATSAPP_GRAPH_API_VERSION],
        ['WHATSAPP_VERIFY_TOKEN', data.WHATSAPP_VERIFY_TOKEN],
      ];

      for (const [path, value] of required) {
        if (value === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [path],
            message: `${path} is required when WHATSAPP_PROVIDER is meta`,
          });
        }
      }
    }

    const transfer = [
      'BILLING_TRANSFER_BENEFICIARY',
      'BILLING_TRANSFER_BANK',
      'BILLING_TRANSFER_CLABE',
    ] as const;
    if (transfer.some((name) => data[name] !== undefined)) {
      for (const name of transfer) {
        if (data[name] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [name],
            message: `${name} is required when transfer details are set`,
          });
        }
      }
    }

    if (data.NODE_ENV !== 'production') {
      return;
    }

    if (data.PANEL_ORIGIN === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['PANEL_ORIGIN'],
        message: 'PANEL_ORIGIN is required in production',
      });
    }

    if (data.BREVO_API_KEY === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['BREVO_API_KEY'],
        message: 'BREVO_API_KEY is required in production',
      });
    }

    if (data.EMAIL_FROM === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_FROM'],
        message: 'EMAIL_FROM is required in production',
      });
    }

    if (data.BREVO_SENDER_NAME === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['BREVO_SENDER_NAME'],
        message: 'BREVO_SENDER_NAME is required in production',
      });
    }

    if (data.PANEL_URL === DEFAULT_PANEL_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['PANEL_URL'],
        message: 'PANEL_URL must be the public panel URL in production',
      });
    }

    if (
      data.PANEL_ORIGIN !== undefined &&
      new URL(data.PANEL_URL).origin !== new URL(data.PANEL_ORIGIN).origin
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['PANEL_URL'],
        message: 'PANEL_URL must match PANEL_ORIGIN in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);
