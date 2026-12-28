import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { evolutionMessenger } from '../src/lib/whatsapp/evolution-client.js';
import { metaMessenger } from '../src/lib/whatsapp/meta-client.js';
import { normalizeMetaMessages } from '../src/types/webhook.js';

vi.mock('../src/config/env.js', async () => {
  const actual = await vi.importActual<typeof import('../src/config/env.js')>(
    '../src/config/env.js',
  );
  return {
    ...actual,
    env: {
      ...actual.env,
      WHATSAPP_PROVIDER: 'meta',
    },
  };
});

vi.mock('../src/lib/whatsapp/meta-client.js', () => ({
  metaMessenger: {
    sendText: vi.fn(),
  },
}));

vi.mock('../src/lib/whatsapp/evolution-client.js', () => ({
  evolutionMessenger: {
    sendText: vi.fn(),
  },
}));

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'test-webhook-secret';
const VERIFY_TOKEN = 'test-verify-token-ok';
const APP_SECRET = 'test-meta-app-secret';
const PHONE_NUMBER_ID = '100000000000001';
const TEST_PHONE = '5215511122233';
const INSTANCE_NAME = 'barberia-demo';

const metaSendText = vi.mocked(metaMessenger.sendText);
const evolutionSendText = vi.mocked(evolutionMessenger.sendText);

function sign(payload: unknown): { body: string; signature: string } {
  const body = JSON.stringify(payload);
  const signature = `sha256=${createHmac('sha256', APP_SECRET).update(body).digest('hex')}`;
  return { body, signature };
}

function textPayload(messageId: string, text = 'hola') {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              metadata: { phone_number_id: PHONE_NUMBER_ID },
              contacts: [
                {
                  wa_id: TEST_PHONE,
                  profile: { name: 'Cliente Meta' },
                },
              ],
              messages: [
                {
                  from: `+${TEST_PHONE}`,
                  id: messageId,
                  type: 'text',
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

async function ensureDemoBusiness(): Promise<string> {
  const business = await prisma.business.upsert({
    where: { evolutionInstanceName: INSTANCE_NAME },
    update: {
      whatsappPhoneNumberId: PHONE_NUMBER_ID,
      isBotActive: true,
      billingExempt: true,
      handoffTimeoutMinutes: 120,
      welcomeMessage: 'Bienvenido',
      address: 'Calle Demo 1',
      mapsUrl: 'https://maps.google.com/?q=demo',
      paymentMethods: 'Efectivo',
    },
    create: {
      name: 'Barbería Demo',
      timezone: 'America/Mexico_City',
      evolutionInstanceName: INSTANCE_NAME,
      whatsappPhoneNumberId: PHONE_NUMBER_ID,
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
  return business.id;
}

async function cleanupTestCustomer(businessId: string): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: {
      businessId_phoneNumber: {
        businessId,
        phoneNumber: TEST_PHONE,
      },
    },
    select: { id: true },
  });

  if (!customer) {
    return;
  }

  const conversation = await prisma.conversation.findUnique({
    where: { customerId: customer.id },
    select: { id: true },
  });

  if (conversation) {
    await prisma.message.deleteMany({
      where: { conversationId: conversation.id },
    });
    await prisma.conversation.delete({ where: { id: conversation.id } });
  }

  await prisma.customer.delete({ where: { id: customer.id } });
}

describe('normalizeMetaMessages', () => {
  it('keeps text messages and drops statuses and other types', () => {
    const inbound = normalizeMetaMessages({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: PHONE_NUMBER_ID },
                statuses: [{ id: 'wamid.status', status: 'read' }],
                messages: [
                  {
                    from: '5215511111111',
                    id: 'wamid.one',
                    type: 'text',
                    text: { body: 'uno' },
                  },
                  {
                    from: '5215522222222',
                    id: 'wamid.image',
                    type: 'image',
                  },
                  {
                    from: '5215533333333',
                    id: 'wamid.two',
                    type: 'text',
                    text: { body: 'dos' },
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(inbound.map((message) => message.whatsappMessageId)).toEqual([
      'wamid.one',
      'wamid.two',
    ]);
    expect(inbound[0]?.fromMe).toBe(false);
  });
});

describe('WhatsApp Cloud API webhook', () => {
  let businessId: string;
  const app = createApp();

  beforeAll(async () => {
    businessId = await ensureDemoBusiness();
  });

  afterEach(async () => {
    metaSendText.mockReset();
    evolutionSendText.mockReset();
    await cleanupTestCustomer(businessId);
  });

  it('returns the hub challenge when the verify token matches', async () => {
    const response = await request(app).get('/webhooks/meta').query({
      'hub.mode': 'subscribe',
      'hub.verify_token': VERIFY_TOKEN,
      'hub.challenge': '123456',
    });

    expect(response.status).toBe(200);
    expect(response.text).toBe('123456');
    expect(response.headers['content-type']).toMatch(/text\/plain/);
  });

  it('rejects a verify token that does not match', async () => {
    const response = await request(app).get('/webhooks/meta').query({
      'hub.mode': 'subscribe',
      'hub.verify_token': 'not-the-verify-token',
      'hub.challenge': '123456',
    });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      error: { code: 'WEBHOOK_UNAUTHORIZED' },
    });
  });

  it('rejects a POST with an invalid signature', async () => {
    const response = await request(app)
      .post('/webhooks/meta')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .send(JSON.stringify(textPayload('wamid.bad-signature')));

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'WEBHOOK_UNAUTHORIZED' },
    });
    expect(metaSendText).not.toHaveBeenCalled();
  });

  it('ignores a status notification', async () => {
    const signed = sign({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: PHONE_NUMBER_ID },
                statuses: [{ id: 'wamid.status-only', status: 'delivered' }],
              },
            },
          ],
        },
      ],
    });

    const response = await request(app)
      .post('/webhooks/meta')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed.signature)
      .send(signed.body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ignored' });
    expect(metaSendText).not.toHaveBeenCalled();
  });

  it('persists inbound text and replies through the Meta client', async () => {
    metaSendText.mockResolvedValue({ whatsappMessageId: 'wamid.bot-reply' });
    const messageId = 'wamid.inbound-menu';
    const signed = sign(textPayload(messageId));

    const response = await request(app)
      .post('/webhooks/meta')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed.signature)
      .send(signed.body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(metaSendText).toHaveBeenCalledOnce();
    expect(metaSendText.mock.calls[0]?.[0]).toMatchObject({
      phone: TEST_PHONE,
      phoneNumberId: PHONE_NUMBER_ID,
    });
    expect(metaSendText.mock.calls[0]?.[0]?.text).toContain('1️⃣ Agendar cita');
    expect(evolutionSendText).not.toHaveBeenCalled();

    const saved = await prisma.message.findUnique({
      where: { whatsappMessageId: messageId },
      select: { author: true, direction: true, body: true },
    });
    expect(saved).toMatchObject({ author: 'CUSTOMER', direction: 'INBOUND' });

    const botMsg = await prisma.message.findUnique({
      where: { whatsappMessageId: 'wamid.bot-reply' },
      select: { author: true, direction: true },
    });
    expect(botMsg).toEqual({ author: 'BOT', direction: 'OUTBOUND' });
  });

  it('does not persist an Evolution webhook while Meta is the provider', async () => {
    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send({
        event: 'MESSAGES_UPSERT',
        instance: INSTANCE_NAME,
        data: {
          key: {
            remoteJid: `${TEST_PHONE}@s.whatsapp.net`,
            fromMe: false,
            id: 'evo-while-meta-1',
          },
          pushName: 'Cliente Prueba',
          message: { conversation: 'hola' },
          messageType: 'conversation',
        },
      });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ignored' });
    expect(evolutionSendText).not.toHaveBeenCalled();
    expect(metaSendText).not.toHaveBeenCalled();

    const saved = await prisma.message.findUnique({
      where: { whatsappMessageId: 'evo-while-meta-1' },
      select: { id: true },
    });
    expect(saved).toBeNull();
  });
});
