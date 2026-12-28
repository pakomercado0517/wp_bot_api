import { DateTime } from 'luxon';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { isServiceActive, serviceActiveWhere } from '../src/modules/billing/access.js';

const NOW = DateTime.fromISO('2026-03-10T16:00:00.000Z', { zone: 'utc' });
const RUN_ID = `billing-${DateTime.utc().toMillis()}`;

const CASES = [
  { key: 'exempt', billingExempt: true, paidUntil: null, active: true },
  { key: 'never-paid', billingExempt: false, paidUntil: null, active: false },
  { key: 'paid', billingExempt: false, paidUntil: NOW.plus({ days: 10 }), active: true },
  { key: 'grace-limit', billingExempt: false, paidUntil: NOW.minus({ days: 5 }), active: true },
  {
    key: 'lapsed',
    billingExempt: false,
    paidUntil: NOW.minus({ days: 5, seconds: 1 }),
    active: false,
  },
].map((item) => ({ ...item, paidUntil: item.paidUntil?.toJSDate() ?? null }));

afterAll(async () => {
  await prisma.business.deleteMany({
    where: { evolutionInstanceName: { startsWith: RUN_ID } },
  });
});

describe('billing access', () => {
  it.each(CASES)('$key', ({ billingExempt, paidUntil, active }) => {
    expect(isServiceActive({ billingExempt, paidUntil }, NOW)).toBe(active);
  });

  it('filters the same businesses in the database', async () => {
    await prisma.business.createMany({
      data: CASES.map((item) => ({
        name: item.key,
        timezone: 'America/Mexico_City',
        evolutionInstanceName: `${RUN_ID}-${item.key}`,
        billingExempt: item.billingExempt,
        paidUntil: item.paidUntil,
        welcomeMessage: 'Hola',
        address: 'Calle 1',
        mapsUrl: 'https://maps.google.com/?q=demo',
        paymentMethods: 'Efectivo',
      })),
    });

    const rows = await prisma.business.findMany({
      where: {
        evolutionInstanceName: { startsWith: RUN_ID },
        ...serviceActiveWhere(NOW),
      },
      select: { name: true },
    });

    expect(rows.map((row) => row.name).sort()).toEqual(
      CASES.filter((item) => item.active)
        .map((item) => item.key)
        .sort(),
    );
  });
});
