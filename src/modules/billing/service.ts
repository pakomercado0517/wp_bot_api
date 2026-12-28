import { DateTime } from 'luxon';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  BillingAccess,
  CreatePaymentBody,
  OperatorBilling,
  OwnerBilling,
  PaymentItem,
  PaymentMutationResponse,
  TransferDetails,
  UpdateSubscriptionBody,
} from '../../types/billing.js';
import { getBillingStatus, graceEndOf } from './access.js';

const accessSelect = {
  billingExempt: true,
  paidUntil: true,
} as const;

const paymentSelect = {
  id: true,
  amount: true,
  currency: true,
  method: true,
  reference: true,
  paidOn: true,
  months: true,
  periodStart: true,
  periodEnd: true,
  voidedAt: true,
  createdAt: true,
} as const;

type PaymentRow = Prisma.PaymentGetPayload<{ select: typeof paymentSelect }>;

function businessNotFound(): AppError {
  return new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
}

function toUtcIso(value: Date): string {
  const iso = DateTime.fromJSDate(value, { zone: 'utc' }).toISO();
  if (iso === null) {
    throw new AppError('Fecha de pago inválida', 500, 'INTERNAL_ERROR');
  }
  return iso;
}

function toPaymentItem(row: PaymentRow): PaymentItem {
  return {
    id: row.id,
    amount: row.amount.toFixed(2),
    currency: row.currency,
    method: row.method,
    reference: row.reference,
    // Columna DATE: Prisma la entrega a medianoche UTC.
    paidOn: toUtcIso(row.paidOn).slice(0, 10),
    months: row.months,
    periodStart: toUtcIso(row.periodStart),
    periodEnd: toUtcIso(row.periodEnd),
    voidedAt: row.voidedAt === null ? null : toUtcIso(row.voidedAt),
    createdAt: toUtcIso(row.createdAt),
  };
}

function toOperatorBilling(access: BillingAccess, now: DateTime): OperatorBilling {
  return {
    status: getBillingStatus(access, now),
    billingExempt: access.billingExempt,
    paidUntil: access.paidUntil === null ? null : toUtcIso(access.paidUntil),
    graceEndsAt:
      access.paidUntil === null ? null : toUtcIso(graceEndOf(access.paidUntil).toJSDate()),
  };
}

function transferDetails(): TransferDetails | null {
  const beneficiary = env.BILLING_TRANSFER_BENEFICIARY;
  const bank = env.BILLING_TRANSFER_BANK;
  const clabe = env.BILLING_TRANSFER_CLABE;
  if (beneficiary === undefined || bank === undefined || clabe === undefined) {
    return null;
  }
  return { beneficiary, bank, clabe };
}

/** Bloquea la fila del negocio para que dos cambios de vigencia no se pisen. */
async function lockBusiness(tx: Prisma.TransactionClient, businessId: string) {
  await tx.$queryRaw`SELECT id FROM businesses WHERE id = ${businessId} FOR UPDATE`;
  const business = await tx.business.findUnique({
    where: { id: businessId },
    select: { ...accessSelect, timezone: true },
  });
  if (!business) {
    throw businessNotFound();
  }
  return business;
}

async function findAccess(businessId: string): Promise<BillingAccess> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: accessSelect,
  });
  if (!business) {
    throw businessNotFound();
  }
  return business;
}

export async function getOwnerBillingService(businessId: string): Promise<OwnerBilling> {
  const billing = toOperatorBilling(await findAccess(businessId), DateTime.utc());
  return {
    status: billing.status,
    paidUntil: billing.paidUntil,
    graceEndsAt: billing.graceEndsAt,
    transfer: transferDetails(),
  };
}

export async function getOperatorBillingService(businessId: string): Promise<OperatorBilling> {
  return toOperatorBilling(await findAccess(businessId), DateTime.utc());
}

export async function listPaymentsService(businessId: string): Promise<PaymentItem[]> {
  await findAccess(businessId);
  const rows = await prisma.payment.findMany({
    where: { businessId },
    orderBy: { createdAt: 'desc' },
    select: paymentSelect,
  });
  return rows.map(toPaymentItem);
}

export async function createPaymentService(
  businessId: string,
  input: CreatePaymentBody,
): Promise<PaymentMutationResponse> {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const business = await lockBusiness(tx, businessId);
      const now = DateTime.utc();
      const localNow = now.setZone(business.timezone);
      const today = localNow.toISODate();
      if (today === null || input.paidOn > today) {
        throw new AppError('La fecha de pago no puede ser futura', 400, 'VALIDATION_ERROR');
      }

      let periodStart = localNow.endOf('day');
      if (business.paidUntil !== null) {
        const current = DateTime.fromJSDate(business.paidUntil, { zone: business.timezone });
        if (current > periodStart) {
          periodStart = current;
        }
      }
      const periodEnd = periodStart.plus({ months: input.months }).endOf('day');

      const payment = await tx.payment.create({
        data: {
          businessId,
          amount: input.amount,
          method: input.method,
          reference: input.reference ?? null,
          paidOn: DateTime.fromISO(input.paidOn, { zone: 'utc' }).toJSDate(),
          months: input.months,
          periodStart: periodStart.toUTC().toJSDate(),
          periodEnd: periodEnd.toUTC().toJSDate(),
          previousPaidUntil: business.paidUntil,
          wasExempt: business.billingExempt,
        },
        select: paymentSelect,
      });

      const updated = await tx.business.update({
        where: { id: businessId },
        data: { paidUntil: payment.periodEnd, billingExempt: false },
        select: accessSelect,
      });

      return { payment: toPaymentItem(payment), billing: toOperatorBilling(updated, now) };
    });

    logger.info({ businessId, paymentId: result.payment.id }, 'Pago registrado');
    return result;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Esa referencia ya está registrada', 409, 'PAYMENT_REFERENCE_TAKEN');
    }
    throw err;
  }
}

export async function voidPaymentService(
  businessId: string,
  paymentId: string,
): Promise<PaymentMutationResponse> {
  const result = await prisma.$transaction(async (tx) => {
    const business = await lockBusiness(tx, businessId);
    const existing = await tx.payment.findFirst({
      where: { id: paymentId, businessId },
      select: { voidedAt: true, periodEnd: true, previousPaidUntil: true, wasExempt: true },
    });

    if (!existing) {
      throw new AppError('Pago no encontrado', 404, 'PAYMENT_NOT_FOUND');
    }
    if (existing.voidedAt !== null) {
      throw new AppError('El pago ya está anulado', 409, 'PAYMENT_ALREADY_VOIDED');
    }
    if (business.paidUntil?.getTime() !== existing.periodEnd.getTime()) {
      throw new AppError(
        'La vigencia cambió después de este pago. Anula primero el más reciente o ajusta la vigencia.',
        409,
        'PAYMENT_NOT_VOIDABLE',
      );
    }

    const now = DateTime.utc();
    const payment = await tx.payment.update({
      where: { id: paymentId, businessId },
      data: { voidedAt: now.toJSDate() },
      select: paymentSelect,
    });
    const updated = await tx.business.update({
      where: { id: businessId },
      data: {
        paidUntil: existing.previousPaidUntil,
        ...(existing.wasExempt ? { billingExempt: true } : {}),
      },
      select: accessSelect,
    });

    return { payment: toPaymentItem(payment), billing: toOperatorBilling(updated, now) };
  });

  logger.info({ businessId, paymentId }, 'Pago anulado');
  return result;
}

export async function updateSubscriptionService(
  businessId: string,
  input: UpdateSubscriptionBody,
): Promise<OperatorBilling> {
  const billing = await prisma.$transaction(async (tx) => {
    const business = await lockBusiness(tx, businessId);
    const { paidUntilDate } = input;
    const updated = await tx.business.update({
      where: { id: businessId },
      data: {
        ...(input.billingExempt !== undefined ? { billingExempt: input.billingExempt } : {}),
        ...(paidUntilDate !== undefined
          ? {
              paidUntil:
                paidUntilDate === null
                  ? null
                  : DateTime.fromISO(paidUntilDate, { zone: business.timezone })
                      .endOf('day')
                      .toUTC()
                      .toJSDate(),
            }
          : {}),
      },
      select: accessSelect,
    });
    return toOperatorBilling(updated, DateTime.utc());
  });

  logger.info({ businessId, status: billing.status }, 'Vigencia ajustada');
  return billing;
}
