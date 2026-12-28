import { DateTime } from 'luxon';
import type { Prisma } from '../../generated/prisma/client.js';
import type { BillingAccess, BillingStatus } from '../../types/billing.js';

export const GRACE_PERIOD_DAYS = 5;

export function graceEndOf(paidUntil: Date): DateTime {
  return DateTime.fromJSDate(paidUntil, { zone: 'utc' }).plus({ days: GRACE_PERIOD_DAYS });
}

export function getBillingStatus(access: BillingAccess, now: DateTime): BillingStatus {
  if (access.billingExempt) {
    return 'EXEMPT';
  }
  if (access.paidUntil === null || now > graceEndOf(access.paidUntil)) {
    return 'SUSPENDED';
  }
  return now <= DateTime.fromJSDate(access.paidUntil, { zone: 'utc' }) ? 'ACTIVE' : 'GRACE';
}

export function isServiceActive(access: BillingAccess, now: DateTime): boolean {
  return getBillingStatus(access, now) !== 'SUSPENDED';
}

/** La misma regla que `isServiceActive`, para filtrar en la base. */
export function serviceActiveWhere(now: DateTime): Prisma.BusinessWhereInput {
  return {
    OR: [
      { billingExempt: true },
      { paidUntil: { gte: now.minus({ days: GRACE_PERIOD_DAYS }).toUTC().toJSDate() } },
    ],
  };
}
