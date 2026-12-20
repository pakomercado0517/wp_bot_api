import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';
import type { CatalogItem } from '../src/types/catalog.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const PASSWORD = 'TestPass123';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');

type Tenant = {
  accessToken: string;
  businessId: string;
};

async function registerTenant(label: 'a' | 'b'): Promise<Tenant> {
  const response = await request(app)
    .post('/api/auth/register')
    .set('X-Operator-Key', OPERATOR_KEY)
    .send({
      email: `catalog-import-${label}-${RUN_ID}@example.test`,
      password: PASSWORD,
      name: label === 'a' ? 'Ana' : 'Luis',
      businessName: `Negocio Import ${label}`,
      timezone: 'America/Mexico_City',
      evolutionInstanceName: `catalog-import-${label}-${RUN_ID}`,
    });

  expect(response.status).toBe(201);
  const body = response.body as AuthTokenResponse;

  return {
    accessToken: body.accessToken,
    businessId: body.user.businessId,
  };
}

function errorCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return undefined;
  }
  const error = body.error;
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }
  return typeof error.code === 'string' ? error.code : undefined;
}

describe('POST /api/catalog/import', () => {
  let tenantA: Tenant;
  let tenantB: Tenant;

  beforeAll(async () => {
    tenantA = await registerTenant('a');
    tenantB = await registerTenant('b');
  });

  afterAll(async () => {
    const ids = [tenantA?.businessId, tenantB?.businessId].filter(
      (id): id is string => id !== undefined,
    );
    if (ids.length > 0) {
      await prisma.business.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('rejects a missing token', async () => {
    const response = await request(app)
      .post('/api/catalog/import')
      .send({
        items: [{ name: 'Corte', price: 250, durationMinutes: 30 }],
      });

    expect(response.status).toBe(401);
    expect(errorCode(response.body)).toBe('UNAUTHORIZED');
  });

  it('creates several items for the authenticated business', async () => {
    const existing = await request(app)
      .post('/api/catalog')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({
        name: 'Servicio previo',
        price: 100,
        durationMinutes: 20,
      });
    expect(existing.status).toBe(201);

    const response = await request(app)
      .post('/api/catalog/import')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({
        items: [
          {
            name: 'Corte clásico',
            description: 'Corte con lavado',
            price: 250,
            durationMinutes: 30,
            sortOrder: 1,
          },
          {
            name: 'Barba',
            price: 150.5,
            durationMinutes: 20,
            isAvailable: false,
            sortOrder: 2,
          },
        ],
      });

    expect(response.status).toBe(201);
    const created = response.body as CatalogItem[];
    expect(created).toHaveLength(2);
    expect(created[0]).toMatchObject({
      name: 'Corte clásico',
      description: 'Corte con lavado',
      price: '250.00',
      currency: 'MXN',
      durationMinutes: 30,
      isAvailable: true,
      sortOrder: 1,
    });
    expect(created[1]).toMatchObject({
      name: 'Barba',
      description: null,
      price: '150.50',
      currency: 'MXN',
      durationMinutes: 20,
      isAvailable: false,
      sortOrder: 2,
    });

    const listA = await request(app)
      .get('/api/catalog')
      .set('Authorization', `Bearer ${tenantA.accessToken}`);
    expect(listA.status).toBe(200);
    const itemsA = listA.body as CatalogItem[];
    expect(itemsA.map((item) => item.name).sort()).toEqual(
      ['Barba', 'Corte clásico', 'Servicio previo'].sort(),
    );

    const stored = await prisma.productService.findMany({
      where: { businessId: tenantA.businessId },
      select: { name: true, businessId: true },
    });
    expect(stored).toHaveLength(3);
    expect(stored.every((item) => item.businessId === tenantA.businessId)).toBe(
      true,
    );
  });

  it('rejects an empty batch or more than 100 items', async () => {
    const empty = await request(app)
      .post('/api/catalog/import')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ items: [] });
    expect(empty.status).toBe(400);
    expect(errorCode(empty.body)).toBe('VALIDATION_ERROR');

    const tooMany = await request(app)
      .post('/api/catalog/import')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({
        items: Array.from({ length: 101 }, (_, index) => ({
          name: `Servicio ${index + 1}`,
          price: 100,
          durationMinutes: 15,
        })),
      });
    expect(tooMany.status).toBe(400);
    expect(errorCode(tooMany.body)).toBe('VALIDATION_ERROR');
  });

  it('does not persist any item when one row is invalid', async () => {
    const before = await prisma.productService.count({
      where: { businessId: tenantA.businessId },
    });

    const response = await request(app)
      .post('/api/catalog/import')
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({
        items: [
          { name: 'Tinte', price: 400, durationMinutes: 60 },
          { name: 'Inválido', price: -10, durationMinutes: 30 },
        ],
      });

    expect(response.status).toBe(400);
    expect(errorCode(response.body)).toBe('VALIDATION_ERROR');

    const after = await prisma.productService.count({
      where: { businessId: tenantA.businessId },
    });
    expect(after).toBe(before);

    const leaked = await prisma.productService.findFirst({
      where: { businessId: tenantA.businessId, name: 'Tinte' },
      select: { id: true },
    });
    expect(leaked).toBeNull();
  });

  it('does not expose imported items to another business', async () => {
    const listB = await request(app)
      .get('/api/catalog')
      .set('Authorization', `Bearer ${tenantB.accessToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body).toEqual([]);

    const storedB = await prisma.productService.count({
      where: { businessId: tenantB.businessId },
    });
    expect(storedB).toBe(0);
  });
});
