import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';
import type { AppointmentDayResponse } from '../src/types/appointments.js';
import type { StaffMember } from '../src/types/staff.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const PASSWORD = 'TestPass123';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');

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
      email: `staff-${label}-${RUN_ID}@example.test`,
      password: PASSWORD,
      name: label === 'a' ? 'Ana' : 'Luis',
      businessName: `Negocio Staff ${label}`,
      timezone: 'America/Mexico_City',
      evolutionInstanceName: `staff-${label}-${RUN_ID}`,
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

describe('staff and day agenda', () => {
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

  it('isolates staff, lists the day and refuses to delete a person with appointments', async () => {
    tenantA = await registerTenant('a');
    tenantB = await registerTenant('b');

    const listA = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(listA.status).toBe(200);
    const membersA = listA.body as StaffMember[];
    expect(membersA.map((member) => member.name)).toEqual(['Ana']);

    const foreign = await request(app)
      .patch(`/api/staff/${tenantB.staffId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ name: 'Ajeno' });
    expect(foreign.status).toBe(404);
    expect((foreign.body as { error: { code: string } }).error.code).toBe(
      'STAFF_NOT_FOUND',
    );

    const created = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ name: 'Beto', sortOrder: 2 });
    expect(created.status).toBe(201);

    const service = await request(app)
      .post('/api/catalog')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({
        name: 'Corte',
        price: 100,
        durationMinutes: 30,
      });
    expect(service.status).toBe(201);
    const productServiceId = (service.body as { id: string }).id;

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

    const day = await request(app)
      .get('/api/appointments')
      .query({ date: '2031-04-07' })
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(day.status).toBe(200);
    const agenda = day.body as AppointmentDayResponse;
    expect(agenda.date).toBe('2031-04-07');
    expect(agenda.appointments).toHaveLength(1);
    expect(agenda.appointments[0]?.staff.id).toBe(tenantA.staffId);
    expect(agenda.appointments[0]?.service.name).toBe('Corte');
    expect(agenda.appointments[0]?.customer.name).toBe('Cliente');

    const otherDay = await request(app)
      .get('/api/appointments')
      .query({ date: '2031-04-07' })
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(otherDay.status).toBe(200);
    expect((otherDay.body as AppointmentDayResponse).appointments).toEqual([]);

    const remove = await request(app)
      .delete(`/api/staff/${tenantA.staffId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(remove.status).toBe(409);
    expect((remove.body as { error: { code: string } }).error.code).toBe('STAFF_IN_USE');

    const hide = await request(app)
      .patch(`/api/staff/${tenantA.staffId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ isActive: false });
    expect(hide.status).toBe(200);
    expect((hide.body as StaffMember).isActive).toBe(false);
  });
});