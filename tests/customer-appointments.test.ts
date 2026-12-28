import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { prisma } from '../src/lib/prisma.js';
import {
  cancelCustomerAppointment,
  rescheduleCustomerAppointment,
} from '../src/modules/appointments/service.js';

const INSTANCE_NAME = 'barberia-demo';
const PHONE_A = '5215599000091';
const PHONE_B = '5215599000092';
const NOW = DateTime.fromISO('2031-01-01T00:00:00.000Z').toJSDate();

describe('customer appointment changes', () => {
  let businessId: string;
  let productServiceId: string;
  let staffAId: string;
  let staffBId: string;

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
        data: { businessId, name: 'Silla cambio A', isActive: true, sortOrder: 11 },
        select: { id: true },
      }),
      prisma.staff.create({
        data: { businessId, name: 'Silla cambio B', isActive: true, sortOrder: 12 },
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
      where: { staffId: { in: [staffAId, staffBId] } },
    });
    await prisma.customer.deleteMany({
      where: { businessId, phoneNumber: { in: [PHONE_A, PHONE_B] } },
    });
  });

  async function createCustomer(phone: string): Promise<string> {
    const customer = await prisma.customer.create({
      data: { businessId, phoneNumber: phone, name: phone },
      select: { id: true },
    });
    return customer.id;
  }

  it('moves an appointment onto a time that overlaps only itself', async () => {
    const customerId = await createCustomer(PHONE_A);
    const startsAt = DateTime.fromISO('2031-04-15T16:00:00.000Z').toJSDate();
    const endsAt = DateTime.fromISO('2031-04-15T16:30:00.000Z').toJSDate();
    const created = await prisma.appointment.create({
      data: {
        businessId,
        customerId,
        productServiceId,
        staffId: staffAId,
        startsAt,
        endsAt,
        status: 'CONFIRMED',
      },
      select: { id: true },
    });

    const nextStart = DateTime.fromISO('2031-04-15T16:15:00.000Z').toJSDate();
    const nextEnd = DateTime.fromISO('2031-04-15T16:45:00.000Z').toJSDate();
    const result = await rescheduleCustomerAppointment({
      businessId,
      customerId,
      appointmentId: created.id,
      startsAt: nextStart,
      endsAt: nextEnd,
      staffId: staffAId,
      assignAnyStaff: false,
      now: NOW,
    });

    expect(result).toEqual({ ok: true });
    const stored = await prisma.appointment.findUniqueOrThrow({
      where: { id: created.id },
      select: { startsAt: true, endsAt: true, staffId: true, status: true },
    });
    expect(stored.startsAt.toISOString()).toBe('2031-04-15T16:15:00.000Z');
    expect(stored.endsAt.toISOString()).toBe('2031-04-15T16:45:00.000Z');
    expect(stored.staffId).toBe(staffAId);
    expect(stored.status).toBe('CONFIRMED');
  });

  it('lets only one of two customers take the same new slot', async () => {
    const [customerA, customerB] = await Promise.all([
      createCustomer(PHONE_A),
      createCustomer(PHONE_B),
    ]);
    const startA = DateTime.fromISO('2031-05-15T16:00:00.000Z').toJSDate();
    const startB = DateTime.fromISO('2031-05-15T17:00:00.000Z').toJSDate();
    const target = DateTime.fromISO('2031-05-15T18:00:00.000Z').toJSDate();
    const targetEnd = DateTime.fromISO('2031-05-15T18:30:00.000Z').toJSDate();

    const [appointmentA, appointmentB] = await Promise.all([
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerA,
          productServiceId,
          staffId: staffAId,
          startsAt: startA,
          endsAt: DateTime.fromISO('2031-05-15T16:30:00.000Z').toJSDate(),
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
      prisma.appointment.create({
        data: {
          businessId,
          customerId: customerB,
          productServiceId,
          staffId: staffAId,
          startsAt: startB,
          endsAt: DateTime.fromISO('2031-05-15T17:30:00.000Z').toJSDate(),
          status: 'CONFIRMED',
        },
        select: { id: true },
      }),
    ]);

    const results = await Promise.all([
      rescheduleCustomerAppointment({
        businessId,
        customerId: customerA,
        appointmentId: appointmentA.id,
        startsAt: target,
        endsAt: targetEnd,
        staffId: staffAId,
        assignAnyStaff: false,
        now: NOW,
      }),
      rescheduleCustomerAppointment({
        businessId,
        customerId: customerB,
        appointmentId: appointmentB.id,
        startsAt: target,
        endsAt: targetEnd,
        staffId: staffAId,
        assignAnyStaff: false,
        now: NOW,
      }),
    ]);

    const won = results.filter((result) => result.ok);
    const lost = results.filter((result) => !result.ok && result.reason === 'SLOT_TAKEN');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);

    const count = await prisma.appointment.count({
      where: {
        businessId,
        staffId: staffAId,
        startsAt: target,
        status: { in: ['PENDING', 'CONFIRMED'] },
      },
    });
    expect(count).toBe(1);
  });

  it('does not cancel an appointment that is already cancelled or belongs to someone else', async () => {
    const [customerA, customerB] = await Promise.all([
      createCustomer(PHONE_A),
      createCustomer(PHONE_B),
    ]);
    const startsAt = DateTime.fromISO('2031-06-15T16:00:00.000Z').toJSDate();
    const endsAt = DateTime.fromISO('2031-06-15T16:30:00.000Z').toJSDate();
    const owned = await prisma.appointment.create({
      data: {
        businessId,
        customerId: customerA,
        productServiceId,
        staffId: staffAId,
        startsAt,
        endsAt,
        status: 'CANCELLED',
      },
      select: { id: true },
    });
    const foreign = await prisma.appointment.create({
      data: {
        businessId,
        customerId: customerB,
        productServiceId,
        staffId: staffBId,
        startsAt,
        endsAt,
        status: 'CONFIRMED',
      },
      select: { id: true },
    });

    const again = await cancelCustomerAppointment({
      businessId,
      customerId: customerA,
      appointmentId: owned.id,
      now: NOW,
    });
    const other = await cancelCustomerAppointment({
      businessId,
      customerId: customerA,
      appointmentId: foreign.id,
      now: NOW,
    });

    expect(again).toEqual({ ok: false, reason: 'NOT_ACTIVE' });
    expect(other).toEqual({ ok: false, reason: 'NOT_ACTIVE' });

    const foreignRow = await prisma.appointment.findUniqueOrThrow({
      where: { id: foreign.id },
      select: { status: true, customerId: true },
    });
    expect(foreignRow.status).toBe('CONFIRMED');
    expect(foreignRow.customerId).toBe(customerB);
  });
});
