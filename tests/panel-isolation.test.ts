import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';

const PASSWORD = 'TestPass123';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');

type RegisteredTenant = {
  accessToken: string;
  userId: string;
  businessId: string;
  email: string;
  catalogItemId: string;
  conversationId: string;
};

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';

async function registerTenant(label: 'a' | 'b'): Promise<RegisteredTenant> {
  const email = `isolation-${label}-${RUN_ID}@example.test`;
  const response = await request(app)
    .post('/api/auth/register')
    .set('X-Operator-Key', OPERATOR_KEY)
    .send({
      email,
      password: PASSWORD,
      name: `Owner ${label.toUpperCase()}`,
      businessName: `Negocio Isolation ${label.toUpperCase()}`,
      timezone: 'America/Mexico_City',
      evolutionInstanceName: `isolation-${label}-${RUN_ID}`,
    });

  expect(response.status).toBe(201);

  const body = response.body as AuthTokenResponse;
  expect(body.accessToken).toBeTruthy();
  expect(body.user.businessId).toBeTruthy();

  const catalogResponse = await request(app)
    .post('/api/catalog')
    .set('Authorization', `Bearer ${body.accessToken}`)
    .send({
      name: `Servicio ${label.toUpperCase()}`,
      description: `Descripción ${label}`,
      price: label === 'a' ? 150 : 250,
      durationMinutes: 30,
      isAvailable: true,
    });

  expect(catalogResponse.status).toBe(201);
  const catalogItemId = (catalogResponse.body as { id: string }).id;

  const phoneNumber = label === 'a' ? '5215500000001' : '5215500000002';
  const customer = await prisma.customer.create({
    data: {
      businessId: body.user.businessId,
      phoneNumber,
      name: `Cliente ${label.toUpperCase()}`,
    },
    select: { id: true },
  });

  const conversation = await prisma.conversation.create({
    data: {
      businessId: body.user.businessId,
      customerId: customer.id,
      handoffStatus: 'BOT_HANDLING',
      flowStep: 'MENU',
      lastMessageAt: DateTime.utc().toJSDate(),
      messages: {
        create: {
          whatsappMessageId: `isolation-msg-${label}-${RUN_ID}`,
          body: 'mensaje de prueba',
          author: 'CUSTOMER',
          direction: 'INBOUND',
        },
      },
    },
    select: { id: true },
  });

  return {
    accessToken: body.accessToken,
    userId: body.user.id,
    businessId: body.user.businessId,
    email,
    catalogItemId,
    conversationId: conversation.id,
  };
}

async function cleanupTenant(businessId: string): Promise<void> {
  await prisma.business.deleteMany({ where: { id: businessId } });
}

describe('panel multi-tenant isolation', () => {
  let tenantA: RegisteredTenant;
  let tenantB: RegisteredTenant;

  beforeAll(async () => {
    tenantA = await registerTenant('a');
    tenantB = await registerTenant('b');
  });

  afterAll(async () => {
    await Promise.all([
      tenantA ? cleanupTenant(tenantA.businessId) : Promise.resolve(),
      tenantB ? cleanupTenant(tenantB.businessId) : Promise.resolve(),
    ]);
  });

  it('lists only catalog items belonging to the authenticated business', async () => {
    const [listA, listB] = await Promise.all([
      request(app)
        .get('/api/catalog')
        .set('Authorization', `Bearer ${tenantA.accessToken}`),
      request(app)
        .get('/api/catalog')
        .set('Authorization', `Bearer ${tenantB.accessToken}`),
    ]);

    expect(listA.status).toBe(200);
    expect(listB.status).toBe(200);

    const idsA = (listA.body as Array<{ id: string }>).map((item) => item.id);
    const idsB = (listB.body as Array<{ id: string }>).map((item) => item.id);

    expect(idsA).toContain(tenantA.catalogItemId);
    expect(idsA).not.toContain(tenantB.catalogItemId);
    expect(idsB).toContain(tenantB.catalogItemId);
    expect(idsB).not.toContain(tenantA.catalogItemId);
  });

  it('lists only conversations belonging to the authenticated business', async () => {
    const [listA, listB] = await Promise.all([
      request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${tenantA.accessToken}`),
      request(app)
        .get('/api/conversations')
        .set('Authorization', `Bearer ${tenantB.accessToken}`),
    ]);

    expect(listA.status).toBe(200);
    expect(listB.status).toBe(200);

    const idsA = (listA.body as Array<{ id: string }>).map((item) => item.id);
    const idsB = (listB.body as Array<{ id: string }>).map((item) => item.id);

    expect(idsA).toContain(tenantA.conversationId);
    expect(idsA).not.toContain(tenantB.conversationId);
    expect(idsB).toContain(tenantB.conversationId);
    expect(idsB).not.toContain(tenantA.conversationId);
  });

  it('returns 404 when A reads or patches catalog owned by B', async () => {
    const getResponse = await request(app)
      .get(`/api/catalog/${tenantB.catalogItemId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);

    expect(getResponse.status).toBe(404);
    expect(getResponse.body).toEqual({
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: 'Ítem de catálogo no encontrado',
      },
    });

    const patchResponse = await request(app)
      .patch(`/api/catalog/${tenantB.catalogItemId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`)
      .send({ name: 'Intento de fuga' });

    expect(patchResponse.status).toBe(404);
    expect(patchResponse.body).toEqual({
      error: {
        code: 'CATALOG_ITEM_NOT_FOUND',
        message: 'Ítem de catálogo no encontrado',
      },
    });

    const stillOwnedByB = await request(app)
      .get(`/api/catalog/${tenantB.catalogItemId}`)
      .set('Authorization', `Bearer ${tenantB.accessToken}`);

    expect(stillOwnedByB.status).toBe(200);
    expect((stillOwnedByB.body as { name: string }).name).toBe('Servicio B');
  });

  it('returns 404 when A reads messages or handoff of a conversation owned by B', async () => {
    const messagesResponse = await request(app)
      .get(`/api/conversations/${tenantB.conversationId}/messages`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);

    expect(messagesResponse.status).toBe(404);
    expect(messagesResponse.body).toEqual({
      error: {
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversación no encontrada',
      },
    });

    const takeResponse = await request(app)
      .post(`/api/conversations/${tenantB.conversationId}/handoff/take`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);

    expect(takeResponse.status).toBe(404);
    expect(takeResponse.body).toEqual({
      error: {
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversación no encontrada',
      },
    });

    const ownedMessages = await request(app)
      .get(`/api/conversations/${tenantB.conversationId}/messages`)
      .set('Authorization', `Bearer ${tenantB.accessToken}`);

    expect(ownedMessages.status).toBe(200);
    expect(Array.isArray(ownedMessages.body)).toBe(true);
    expect((ownedMessages.body as unknown[]).length).toBeGreaterThan(0);
  });

  it('lets A read its own catalog and conversation resources', async () => {
    const catalog = await request(app)
      .get(`/api/catalog/${tenantA.catalogItemId}`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);

    expect(catalog.status).toBe(200);
    expect((catalog.body as { id: string }).id).toBe(tenantA.catalogItemId);

    const messages = await request(app)
      .get(`/api/conversations/${tenantA.conversationId}/messages`)
      .set('Authorization', `Bearer ${tenantA.accessToken}`);

    expect(messages.status).toBe(200);
    expect(Array.isArray(messages.body)).toBe(true);
  });
});
