import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';
import type { ClosureItem } from '../src/types/closures.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const PASSWORD = 'TestPass123';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const timezone = 'America/Mexico_City';

type Tenant = {
  accessToken: string;
  businessId: string;
};

async function registerTenant(label: 'a' | 'b'): Promise<Tenant> {
  const response = await request(app)
    .post('/api/auth/register')
    .set('X-Operator-Key', OPERATOR_KEY)
    .send({
      email: `closure-${label}-${RUN_ID}@example.test`,
      password: PASSWORD,
      name: label === 'a' ? 'Ana' : 'Luis',
      businessName: `Negocio Cierres ${label}`,
      timezone,
      evolutionInstanceName: `closure-${label}-${RUN_ID}`,
    });

  expect(response.status).toBe(201);
  const body = response.body as AuthTokenResponse;
  return {
    accessToken: body.accessToken,
    businessId: body.user.businessId,
  };
}

describe('business closures', () => {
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

  it('creates, lists, rejects duplicates and isolates tenants', async () => {
    tenantA = await registerTenant('a');
    tenantB = await registerTenant('b');

    const today = DateTime.utc().setZone(timezone).startOf('day');
    const future = today.plus({ days: 10 }).toISODate();
    const yesterday = today.minus({ days: 1 }).toISODate();
    expect(future).not.toBeNull();
    expect(yesterday).not.toBeNull();

    await prisma.businessClosure.create({
      data: {
        businessId: tenantA.businessId,
        date: DateTime.fromISO('2020-01-01', { zone: 'utc' }).toJSDate(),
        label: 'Viejo',
      },
    });

    const created = await request(app)
      .post('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ date: future, label: '  Navidad  ' });
    expect(created.status).toBe(201);
    const closure = created.body as ClosureItem;
    expect(closure.date).toBe(future);
    expect(closure.label).toBe('Navidad');

    const blank = await request(app)
      .post('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ date: today.toISODate(), label: '   ' });
    expect(blank.status).toBe(201);
    expect((blank.body as ClosureItem).label).toBeNull();

    const past = await request(app)
      .post('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ date: yesterday });
    expect(past.status).toBe(400);
    expect((past.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');

    const duplicate = await request(app)
      .post('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ date: future });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body as { error: { code: string } }).error.code).toBe(
      'CLOSURE_DATE_TAKEN',
    );

    const listA = await request(app)
      .get('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(listA.status).toBe(200);
    const items = listA.body as ClosureItem[];
    expect(items.map((item) => item.date)).toEqual([today.toISODate(), future]);
    expect(items.some((item) => item.label === 'Viejo')).toBe(false);

    const listB = await request(app)
      .get('/api/closures')
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body).toEqual([]);

    const foreign = await request(app)
      .delete(`/api/closures/${closure.id}`)
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(foreign.status).toBe(404);
    expect((foreign.body as { error: { code: string } }).error.code).toBe(
      'CLOSURE_NOT_FOUND',
    );

    const removed = await request(app)
      .delete(`/api/closures/${closure.id}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(removed.status).toBe(204);

    const after = await request(app)
      .get('/api/closures')
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect((after.body as ClosureItem[]).map((item) => item.date)).toEqual([
      today.toISODate(),
    ]);
  });
});
