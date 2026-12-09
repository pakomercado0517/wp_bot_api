import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';
import type {
  AppointmentBookItem,
  AppointmentBookResponse,
} from '../src/types/appointments.js';
import type { ConversationListItem } from '../src/types/conversations.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const PASSWORD = 'TestPass123';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const ZONE = 'America/Mexico_City';

type Tenant = {
  accessToken: string;
  businessId: string;
  staffId: string;
};

async function registerTenant(label: 'a' | 'b'): Promise<Tenant> {
  const response = await request(app)
    .post('/api/auth/register')
    .set('X-Operator-Key', OPERATOR_KEY)
    .send({
      email: `book-${label}-${RUN_ID}@example.test`,
      password: PASSWORD,
      name: label === 'a' ? 'Ana' : 'Luis',
      businessName: `Negocio Book ${label}`,
      timezone: ZONE,
      evolutionInstanceName: `book-${label}-${RUN_ID}`,
    });

  expect(response.status).toBe(201);
  const body = response.body as AuthTokenResponse;
  const staff = await prisma.staff.findFirst({
    where: { businessId: body.user.businessId },
    select: { id: true },
  });
  expect(staff).not.toBeNull();

  return {
    accessToken: body.accessToken,
    businessId: body.user.businessId,
    staffId: staff!.id,
  };
}

async function createService(accessToken: string): Promise<string> {
  const response = await request(app)
    .post('/api/catalog')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ name: 'Corte', price: 100, durationMinutes: 30 });
  expect(response.status).toBe(201);
  return (response.body as { id: string }).id;
}

describe('appointment book, cancel and inbox', () => {
  let tenantA: Tenant;
  let tenantB: Tenant;

  afterAll(async () => {
    const ids = [tenantA?.businessId, tenantB?.businessId].filter(
      (id): id is string => id !== undefined,
    );
    if (ids.length > 0) {
      await prisma.business.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('lists a range, isolates tenants and rejects an invalid span', async () => {
    tenantA = await registerTenant('a');
    tenantB = await registerTenant('b');
    const productServiceId = await createService(tenantA.accessToken);

    const otherStaff = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ name: 'Beto', sortOrder: 2 });
    expect(otherStaff.status).toBe(201);
    const otherStaffId = (otherStaff.body as { id: string }).id;

    const starts = DateTime.fromISO('2031-04-07T16:00:00.000Z');
    const customer = await prisma.customer.create({
      data: {
        businessId: tenantA.businessId,
        phoneNumber: `52155${RUN_ID.slice(-8)}`,
        name: 'Cliente',
      },
      select: { id: true },
    });
    await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: customer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: starts.toJSDate(),
        endsAt: starts.plus({ minutes: 30 }).toJSDate(),
        status: 'CONFIRMED',
      },
    });

    const book = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-04-01', to: '2031-04-30' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(book.status).toBe(200);
    const body = book.body as AppointmentBookResponse;
    expect(body.from).toBe('2031-04-01');
    expect(body.to).toBe('2031-04-30');
    expect(body.appointments).toHaveLength(1);
    expect(body.appointments[0]?.staff.id).toBe(tenantA.staffId);
    expect(body.appointments[0]?.service.name).toBe('Corte');
    expect(body.appointments[0]?.customer.name).toBe('Cliente');
    expect(body.appointments[0]?.createdAt).toEqual(expect.any(String));

    const outside = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-04-01', to: '2031-04-02' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(outside.status).toBe(200);
    expect((outside.body as AppointmentBookResponse).appointments).toEqual([]);

    const filtered = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-04-01', to: '2031-04-30', staffId: otherStaffId })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(filtered.status).toBe(200);
    expect((filtered.body as AppointmentBookResponse).appointments).toEqual([]);

    const foreignStaff = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-04-01', to: '2031-04-30', staffId: tenantB.staffId })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(foreignStaff.status).toBe(404);
    expect((foreignStaff.body as { error: { code: string } }).error.code).toBe(
      'STAFF_NOT_FOUND',
    );

    const otherBusiness = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-04-01', to: '2031-04-30' })
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(otherBusiness.status).toBe(200);
    expect((otherBusiness.body as AppointmentBookResponse).appointments).toEqual([]);

    const inverted = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-05-01', to: '2031-04-01' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(inverted.status).toBe(400);
    expect((inverted.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const tooLong = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-01-01', to: '2031-05-01' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(tooLong.status).toBe(400);
    expect((tooLong.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('cancels an appointment, frees the slot and hides it from the other business', async () => {
    const productServiceId = await createService(tenantA.accessToken);
    const starts = DateTime.fromISO('2031-06-15T16:00:00.000Z');
    const customer = await prisma.customer.create({
      data: {
        businessId: tenantA.businessId,
        phoneNumber: `52166${RUN_ID.slice(-8)}`,
        name: 'Mara',
      },
      select: { id: true },
    });
    const created = await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: customer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: starts.toJSDate(),
        endsAt: starts.plus({ minutes: 30 }).toJSDate(),
        status: 'CONFIRMED',
      },
      select: { id: true },
    });

    const foreign = await request(app)
      .post(`/api/appointments/${created.id}/cancel`)
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(foreign.status).toBe(404);
    expect((foreign.body as { error: { code: string } }).error.code).toBe(
      'APPOINTMENT_NOT_FOUND',
    );

    const cancelled = await request(app)
      .post(`/api/appointments/${created.id}/cancel`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(cancelled.status).toBe(200);
    expect((cancelled.body as AppointmentBookItem).status).toBe('CANCELLED');

    const again = await request(app)
      .post(`/api/appointments/${created.id}/cancel`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(again.status).toBe(200);
    expect((again.body as AppointmentBookItem).status).toBe('CANCELLED');

    const book = await request(app)
      .get('/api/appointments/book')
      .query({ from: '2031-06-01', to: '2031-06-30', status: 'CANCELLED' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(book.status).toBe(200);
    const rows = (book.body as AppointmentBookResponse).appointments;
    expect(rows.map((row) => row.id)).toContain(created.id);

    const replacement = await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: customer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: starts.toJSDate(),
        endsAt: starts.plus({ minutes: 30 }).toJSDate(),
        status: 'CONFIRMED',
      },
      select: { id: true },
    });
    expect(replacement.id).not.toBe(created.id);

    const count = await prisma.appointment.count({
      where: {
        businessId: tenantA.businessId,
        staffId: tenantA.staffId,
        startsAt: starts.toJSDate(),
      },
    });
    expect(count).toBe(2);
  });

  it('shows the next active appointment, or the latest when none is upcoming', async () => {
    const productServiceId = await createService(tenantA.accessToken);
    const now = DateTime.utc();

    const upcomingCustomer = await prisma.customer.create({
      data: {
        businessId: tenantA.businessId,
        phoneNumber: `52177${RUN_ID.slice(-8)}`,
        name: 'Nico',
      },
      select: { id: true },
    });
    await prisma.conversation.create({
      data: {
        businessId: tenantA.businessId,
        customerId: upcomingCustomer.id,
      },
    });
    const sooner = now.plus({ days: 2 }).startOf('hour');
    const later = now.plus({ days: 4 }).startOf('hour');
    const soonerRow = await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: upcomingCustomer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: sooner.toJSDate(),
        endsAt: sooner.plus({ minutes: 30 }).toJSDate(),
        status: 'CONFIRMED',
      },
      select: { id: true },
    });
    await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: upcomingCustomer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: later.toJSDate(),
        endsAt: later.plus({ minutes: 30 }).toJSDate(),
        status: 'PENDING',
      },
    });

    const pastCustomer = await prisma.customer.create({
      data: {
        businessId: tenantA.businessId,
        phoneNumber: `52188${RUN_ID.slice(-8)}`,
        name: 'Rita',
      },
      select: { id: true },
    });
    await prisma.conversation.create({
      data: {
        businessId: tenantA.businessId,
        customerId: pastCustomer.id,
      },
    });
    const older = now.minus({ days: 5 }).startOf('hour');
    const newer = now.minus({ days: 1 }).startOf('hour');
    await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: pastCustomer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: older.toJSDate(),
        endsAt: older.plus({ minutes: 30 }).toJSDate(),
        status: 'CONFIRMED',
      },
    });
    const newestPast = await prisma.appointment.create({
      data: {
        businessId: tenantA.businessId,
        customerId: pastCustomer.id,
        productServiceId,
        staffId: tenantA.staffId,
        startsAt: newer.toJSDate(),
        endsAt: newer.plus({ minutes: 30 }).toJSDate(),
        status: 'CANCELLED',
      },
      select: { id: true },
    });

    const list = await request(app)
      .get('/api/conversations')
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(list.status).toBe(200);
    const conversations = list.body as ConversationListItem[];

    const upcoming = conversations.find(
      (conversation) => conversation.customer.id === upcomingCustomer.id,
    );
    const past = conversations.find(
      (conversation) => conversation.customer.id === pastCustomer.id,
    );
    expect(upcoming?.appointment?.id).toBe(soonerRow.id);
    expect(upcoming?.appointment?.status).toBe('CONFIRMED');
    expect(upcoming?.appointment?.serviceName).toBe('Corte');
    expect(upcoming?.appointment?.staffName).toBe('Ana');
    expect(past?.appointment?.id).toBe(newestPast.id);
    expect(past?.appointment?.status).toBe('CANCELLED');
  });
});
