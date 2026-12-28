import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { Prisma } from '../src/generated/prisma/client.js';
import { prisma } from '../src/lib/prisma.js';

const INSTANCE_NAME = 'barberia-demo';
const TEST_PHONE_A = '5215599000001';
const TEST_PHONE_B = '5215599000002';

describe('appointment concurrency', () => {
  let businessId: string;
  let productServiceId: string;
  let staffAId: string;
  let staffBId: string;
  let customerAId: string;
  let customerBId: string;
  const startsAt = DateTime.fromISO('2030-06-15T16:00:00.000Z').toJSDate();
  const endsAt = DateTime.fromISO('2030-06-15T16:30:00.000Z').toJSDate();

  beforeAll(async () => {
    const business = await prisma.business.upsert({
      where: { evolutionInstanceName: INSTANCE_NAME },
      update: {},
      create: {
        name: 'Barbería Demo',
        timezone: 'America/Mexico_City',
        evolutionInstanceName: INSTANCE_NAME,
        isBotActive: true,
        billingExempt: true,
        welcomeMessage: 'Bienvenido',
        address: 'Calle Demo 1',
        mapsUrl: 'https://maps.google.com/?q=demo',
        paymentMethods: 'Efectivo',
        handoffTimeoutMinutes: 120,
      },
      select: { id: true },
    });
    businessId = business.id;

    const product = await prisma.productService.findFirst({
      where: { businessId, isAvailable: true },
      orderBy: { sortOrder: 'asc' },
      select: { id: true },
    });

    if (product) {
      productServiceId = product.id;
    } else {
      const created = await prisma.productService.create({
        data: {
          businessId,
          name: 'Corte test',
          description: null,
          price: 100,
          currency: 'MXN',
          durationMinutes: 30,
          isAvailable: true,
          sortOrder: 0,
        },
        select: { id: true },
      });
      productServiceId = created.id;
    }

    const [staffA, staffB] = await Promise.all([
      prisma.staff.create({
        data: {
          businessId,
          name: 'Silla A',
          isActive: true,
          sortOrder: 1,
        },
        select: { id: true },
      }),
      prisma.staff.create({
        data: {
          businessId,
          name: 'Silla B',
          isActive: true,
          sortOrder: 2,
        },
        select: { id: true },
      }),
    ]);
    staffAId = staffA.id;
    staffBId = staffB.id;
  });

  afterAll(async () => {
    await prisma.appointment.deleteMany({
      where: { staffId: { in: [staffAId, staffBId] } },
    });
    await prisma.staff.deleteMany({
      where: { id: { in: [staffAId, staffBId] } },
    });
  });

  afterEach(async () => {
    await prisma.appointment.deleteMany({
      where: {
        businessId,
        startsAt,
      },
    });

    await prisma.customer.deleteMany({
      where: {
        businessId,
        phoneNumber: { in: [TEST_PHONE_A, TEST_PHONE_B] },
      },
    });
  });

  it('allows only one of two concurrent creates for the same slot', async () => {
    const [customerA, customerB] = await Promise.all([
      prisma.customer.create({
        data: {
          businessId,
          phoneNumber: TEST_PHONE_A,
          name: 'Cliente A',
        },
        select: { id: true },
      }),
      prisma.customer.create({
        data: {
          businessId,
          phoneNumber: TEST_PHONE_B,
          name: 'Cliente B',
        },
        select: { id: true },
      }),
    ]);
    customerAId = customerA.id;
    customerBId = customerB.id;

    const results = await Promise.allSettled([
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerAId,
          productServiceId,
          staffId: staffAId,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerBId,
          productServiceId,
          staffId: staffAId,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejection = rejected[0] as PromiseRejectedResult;
    expect(rejection.reason).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(
      (rejection.reason as Prisma.PrismaClientKnownRequestError).code,
    ).toBe('P2002');

    const count = await prisma.appointment.count({
      where: { businessId, staffId: staffAId, startsAt },
    });
    expect(count).toBe(1);
  });

  it('allows the same start time for two different people', async () => {
    const [customerA, customerB] = await Promise.all([
      prisma.customer.create({
        data: {
          businessId,
          phoneNumber: TEST_PHONE_A,
          name: 'Cliente A',
        },
        select: { id: true },
      }),
      prisma.customer.create({
        data: {
          businessId,
          phoneNumber: TEST_PHONE_B,
          name: 'Cliente B',
        },
        select: { id: true },
      }),
    ]);

    const results = await Promise.allSettled([
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerA.id,
          productServiceId,
          staffId: staffAId,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerB.id,
          productServiceId,
          staffId: staffBId,
          startsAt,
          endsAt,
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2);

    const count = await prisma.appointment.count({
      where: { businessId, startsAt, staffId: { in: [staffAId, staffBId] } },
    });
    expect(count).toBe(2);
  });
});
