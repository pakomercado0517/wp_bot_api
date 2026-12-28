import { z } from 'zod';

export const paymentMethodSchema = z.enum(['SPEI', 'CASH', 'DEBIT_CARD', 'CREDIT_CARD']);

export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const createPaymentSchema = z
  .object({
    amount: z
      .number()
      .positive('El monto debe ser mayor a 0')
      .max(99_999_999.99, 'El monto es demasiado grande')
      .multipleOf(0.01, 'El monto admite máximo 2 decimales'),
    method: paymentMethodSchema,
    reference: z
      .string()
      .trim()
      .min(1, 'La referencia no puede estar vacía')
      .max(60, 'La referencia admite máximo 60 caracteres')
      .toUpperCase()
      .optional(),
    paidOn: z.iso.date('Fecha inválida, usa YYYY-MM-DD'),
    months: z.number().int().min(1).max(12),
  })
  .superRefine((payment, ctx) => {
    if (payment.method === 'SPEI' && payment.reference === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['reference'],
        message: 'La referencia es obligatoria en transferencias SPEI',
      });
    }
  });

export type CreatePaymentBody = z.infer<typeof createPaymentSchema>;

export const updateSubscriptionSchema = z
  .object({
    billingExempt: z.boolean().optional(),
    paidUntilDate: z.iso.date('Fecha inválida, usa YYYY-MM-DD').nullable().optional(),
  })
  .refine(
    (value) => value.billingExempt !== undefined || value.paidUntilDate !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar' },
  );

export type UpdateSubscriptionBody = z.infer<typeof updateSubscriptionSchema>;

export const paymentParamsSchema = z.object({
  businessId: z.string().min(1, 'El negocio es obligatorio'),
  paymentId: z.string().min(1, 'El pago es obligatorio'),
});

export type PaymentParams = z.infer<typeof paymentParamsSchema>;

export type BillingAccess = {
  billingExempt: boolean;
  paidUntil: Date | null;
};

export type BillingStatus = 'EXEMPT' | 'ACTIVE' | 'GRACE' | 'SUSPENDED';

export type OperatorBilling = {
  status: BillingStatus;
  billingExempt: boolean;
  paidUntil: string | null;
  graceEndsAt: string | null;
};

export type TransferDetails = {
  beneficiary: string;
  bank: string;
  clabe: string;
};

export type OwnerBilling = {
  status: BillingStatus;
  paidUntil: string | null;
  graceEndsAt: string | null;
  transfer: TransferDetails | null;
};

export type PaymentItem = {
  id: string;
  amount: string;
  currency: string;
  method: PaymentMethod;
  reference: string | null;
  paidOn: string;
  months: number;
  periodStart: string;
  periodEnd: string;
  voidedAt: string | null;
  createdAt: string;
};

export type PaymentMutationResponse = {
  payment: PaymentItem;
  billing: OperatorBilling;
};
