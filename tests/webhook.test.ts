import { createHmac } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { evolutionMessenger } from '../src/lib/whatsapp/evolution-client.js';
import { emailSender } from '../src/lib/email/email-sender.js';
import { replyJidFromJids } from '../src/types/webhook.js';

vi.mock('../src/lib/whatsapp/evolution-client.js', () => ({
  evolutionMessenger: {
    sendText: vi.fn(),
    findReplyJid: vi.fn(),
  },
}));

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'test-webhook-secret';
const TEST_PHONE = '5215512345678';
const INSTANCE_NAME = 'barberia-demo';

const sendTextMock = vi.mocked(evolutionMessenger.sendText);
const findReplyJidMock = vi.mocked(evolutionMessenger.findReplyJid);

function expectTypingDelay(): void {
  const delayMs = sendTextMock.mock.calls[0]?.[0]?.delayMs;
  expect(delayMs).toBeGreaterThanOrEqual(2000);
  expect(delayMs).toBeLessThanOrEqual(4000);
}

function textPayload(overrides: {
  messageId: string;
  fromMe?: boolean;
  text?: string;
  event?: string;
  remoteJid?: string;
  remoteJidAlt?: string;
}) {
  return {
    event: overrides.event ?? 'MESSAGES_UPSERT',
    instance: INSTANCE_NAME,
    data: {
      key: {
        remoteJid: overrides.remoteJid ?? `${TEST_PHONE}@s.whatsapp.net`,
        ...(overrides.remoteJidAlt !== undefined ? { remoteJidAlt: overrides.remoteJidAlt } : {}),
        fromMe: overrides.fromMe ?? false,
        id: overrides.messageId,
      },
      pushName: 'Cliente Prueba',
      message: {
        conversation: overrides.text ?? 'Hola',
      },
      messageType: 'conversation',
    },
  };
}

async function ensureDemoBusiness(): Promise<string> {
  const business = await prisma.business.upsert({
    where: { evolutionInstanceName: INSTANCE_NAME },
    update: {
      isBotActive: true,
      billingExempt: true,
      paidUntil: null,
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

describe('replyJidFromJids', () => {
  it('keeps the lid and drops the device suffix', () => {
    expect(
      replyJidFromJids('5215512345678@s.whatsapp.net', '52372948660324:56@lid'),
    ).toBe('52372948660324@lid');
    expect(
      replyJidFromJids('52372948660324@lid', '5215512345678@s.whatsapp.net'),
    ).toBe('52372948660324@lid');
  });

  it('returns undefined when both jids are phone numbers', () => {
    expect(
      replyJidFromJids('5215512345678@s.whatsapp.net', '5215512345678@s.whatsapp.net'),
    ).toBeUndefined();
  });
});

describe('POST /webhooks/evolution/:secret', () => {
  let businessId: string;
  const app = createApp();

  beforeAll(async () => {
    businessId = await ensureDemoBusiness();
  });

  afterEach(async () => {
    sendTextMock.mockReset();
    findReplyJidMock.mockReset();
    await cleanupTestCustomer(businessId);
  });

  it('rejects an invalid secret with 401', async () => {
    const response = await request(app)
      .post('/webhooks/evolution/wrong-secret')
      .send(textPayload({ messageId: 'msg-unauthorized' }));

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'WEBHOOK_UNAUTHORIZED' },
    });
    expect(sendTextMock).not.toHaveBeenCalled();
  });

  it('ignores non-text events with 200', async () => {
    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send({
        event: 'CONNECTION_UPDATE',
        instance: INSTANCE_NAME,
        data: {
          key: {},
        },
      });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ignored' });
    expect(sendTextMock).not.toHaveBeenCalled();
  });

  it('emails the owner once per close and again after the session reopens', async () => {
    const owner = await prisma.user.findFirst({
      where: { businessId, role: 'OWNER' },
      select: { id: true },
    });
    if (!owner) {
      await prisma.user.create({
        data: {
          businessId,
          email: `disconnect-${businessId}@example.test`,
          passwordHash: 'not-used',
          name: 'Dueño',
          role: 'OWNER',
        },
      });
    }

    await prisma.business.update({
      where: { id: businessId },
      data: { whatsappCloseNotifiedAt: null },
    });

    const sendDisconnect = vi
      .spyOn(emailSender, 'sendWhatsappDisconnectedEmail')
      .mockResolvedValue();

    const post = (state: 'close' | 'open') =>
      request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send({
          event: 'CONNECTION_UPDATE',
          instance: INSTANCE_NAME,
          data: { state },
        });

    const first = await post('close');
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ status: 'processed' });
    expect(sendDisconnect).toHaveBeenCalledOnce();

    const repeated = await post('close');
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual({ status: 'processed' });
    expect(sendDisconnect).toHaveBeenCalledOnce();

    const reopened = await post('open');
    expect(reopened.status).toBe(200);
    expect(reopened.body).toEqual({ status: 'processed' });

    const again = await post('close');
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ status: 'processed' });
    expect(sendDisconnect).toHaveBeenCalledTimes(2);

    sendDisconnect.mockRestore();
    await prisma.business.update({
      where: { id: businessId },
      data: { whatsappCloseNotifiedAt: null },
    });
  });

  it('persists inbound text and replies with the menu', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-1' });

    const messageId = 'msg-inbound-1';
    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId, text: 'hola' }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(sendTextMock).toHaveBeenCalledOnce();
    expect(sendTextMock.mock.calls[0]?.[0]?.text).toContain('1️⃣ Agendar cita');
    expect(sendTextMock.mock.calls[0]?.[0]?.phone).toBe(TEST_PHONE);
    expectTypingDelay();

    const saved = await prisma.message.findUnique({
      where: { whatsappMessageId: messageId },
      select: { author: true, direction: true },
    });
    expect(saved).toEqual({ author: 'CUSTOMER', direction: 'INBOUND' });

    const botMsg = await prisma.message.findUnique({
      where: { whatsappMessageId: 'bot-reply-1' },
      select: { author: true, direction: true },
    });
    expect(botMsg).toEqual({ author: 'BOT', direction: 'OUTBOUND' });
  });

  it('replies to the lid and keeps the phone number on the customer', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-lid' });

    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(
        textPayload({
          messageId: 'msg-lid-reply',
          text: 'hola',
          remoteJid: `${TEST_PHONE}@s.whatsapp.net`,
          remoteJidAlt: '52372948660324:56@lid',
        }),
      );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(sendTextMock).toHaveBeenCalledOnce();
    expect(sendTextMock.mock.calls[0]?.[0]?.phone).toBe('52372948660324@lid');
    expect(findReplyJidMock).not.toHaveBeenCalled();
    expectTypingDelay();

    const customer = await prisma.customer.findUnique({
      where: {
        businessId_phoneNumber: {
          businessId,
          phoneNumber: TEST_PHONE,
        },
      },
      select: { id: true },
    });
    expect(customer).not.toBeNull();
  });

  it('uses the lid stored by Evolution when the webhook only has the phone', async () => {
    findReplyJidMock.mockResolvedValue('52372948660324@lid');
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-stored-lid' });

    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId: 'msg-stored-lid', text: 'hola' }));

    expect(response.status).toBe(200);
    expect(findReplyJidMock).toHaveBeenCalledOnce();
    expect(findReplyJidMock.mock.calls[0]?.[0]).toMatchObject({
      instanceName: INSTANCE_NAME,
      messageId: 'msg-stored-lid',
    });
    expect(sendTextMock.mock.calls[0]?.[0]?.phone).toBe('52372948660324@lid');
    expectTypingDelay();
  });

  it('stays silent when the bot is off', async () => {
    await prisma.business.update({
      where: { id: businessId },
      data: { isBotActive: false },
    });

    try {
      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-bot-off', text: 'hola' }));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'processed' });
      expect(sendTextMock).not.toHaveBeenCalled();
    } finally {
      await prisma.business.update({
        where: { id: businessId },
        data: { isBotActive: true },
      });
    }
  });

  it('stays silent but stores the message when the payment has lapsed', async () => {
    await prisma.business.update({
      where: { id: businessId },
      data: {
        billingExempt: false,
        paidUntil: DateTime.utc().minus({ days: 6 }).toJSDate(),
      },
    });

    try {
      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-unpaid', text: 'hola' }));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'processed' });
      expect(sendTextMock).not.toHaveBeenCalled();
      expect(
        await prisma.message.count({ where: { whatsappMessageId: 'msg-unpaid' } }),
      ).toBe(1);
    } finally {
      await prisma.business.update({
        where: { id: businessId },
        data: { billingExempt: true, paidUntil: null },
      });
    }
  });

  it('keeps replying during the grace period', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-grace' });
    await prisma.business.update({
      where: { id: businessId },
      data: {
        billingExempt: false,
        paidUntil: DateTime.utc().minus({ days: 4 }).toJSDate(),
      },
    });

    try {
      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-grace', text: 'hola' }));

      expect(response.status).toBe(200);
      expect(sendTextMock).toHaveBeenCalledOnce();
    } finally {
      await prisma.business.update({
        where: { id: businessId },
        data: { billingExempt: true, paidUntil: null },
      });
    }
  });

  it('returns duplicate for the same whatsapp message id', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-dup' });

    const messageId = 'msg-duplicate-1';
    const first = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId }));
    expect(first.body).toEqual({ status: 'processed' });

    sendTextMock.mockClear();

    const second = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId }));

    expect(second.status).toBe(200);
    expect(second.body).toEqual({ status: 'duplicate' });
    expect(sendTextMock).not.toHaveBeenCalled();

    const count = await prisma.message.count({
      where: { whatsappMessageId: messageId },
    });
    expect(count).toBe(1);
  });

  it('stores fromMe as HUMAN and switches to HUMAN_HANDLING', async () => {
    const messageId = 'msg-from-me-1';
    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId, fromMe: true, text: 'Te atiendo yo' }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(sendTextMock).not.toHaveBeenCalled();

    const saved = await prisma.message.findUnique({
      where: { whatsappMessageId: messageId },
      select: { author: true, direction: true },
    });
    expect(saved).toEqual({ author: 'HUMAN', direction: 'OUTBOUND' });

    const customer = await prisma.customer.findUnique({
      where: {
        businessId_phoneNumber: {
          businessId,
          phoneNumber: TEST_PHONE,
        },
      },
      select: {
        conversation: {
          select: { handoffStatus: true },
        },
      },
    });
    expect(customer?.conversation?.handoffStatus).toBe('HUMAN_HANDLING');
  });

  it('stays silent while HUMAN_HANDLING is recent', async () => {
    const customer = await prisma.customer.create({
      data: {
        businessId,
        phoneNumber: TEST_PHONE,
        name: 'Cliente Prueba',
      },
      select: { id: true },
    });

    await prisma.conversation.create({
      data: {
        businessId,
        customerId: customer.id,
        handoffStatus: 'HUMAN_HANDLING',
        flowStep: 'MENU',
        lastMessageAt: DateTime.utc().minus({ minutes: 10 }).toJSDate(),
      },
    });

    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId: 'msg-human-recent', text: 'hola' }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(sendTextMock).not.toHaveBeenCalled();
  });

  it('resumes the bot after handoff timeout', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-reply-timeout' });

    const customer = await prisma.customer.create({
      data: {
        businessId,
        phoneNumber: TEST_PHONE,
        name: 'Cliente Prueba',
      },
      select: { id: true },
    });

    await prisma.conversation.create({
      data: {
        businessId,
        customerId: customer.id,
        handoffStatus: 'HUMAN_HANDLING',
        flowStep: 'MENU',
        lastMessageAt: DateTime.utc().minus({ hours: 3 }).toJSDate(),
      },
    });

    const response = await request(app)
      .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
      .send(textPayload({ messageId: 'msg-human-timeout', text: 'hola' }));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'processed' });
    expect(sendTextMock).toHaveBeenCalledOnce();
    expect(sendTextMock.mock.calls[0]?.[0]?.text).toContain('1️⃣ Agendar cita');
    expect(sendTextMock.mock.calls[0]?.[0]?.phone).toBe(TEST_PHONE);
    expectTypingDelay();

    const conversation = await prisma.conversation.findUnique({
      where: { customerId: customer.id },
      select: { handoffStatus: true },
    });
    expect(conversation?.handoffStatus).toBe('BOT_HANDLING');
  });

  it('answers the Meta verification challenge while Evolution is active', async () => {
    const response = await request(app).get('/webhooks/meta').query({
      'hub.mode': 'subscribe',
      'hub.verify_token': process.env.WHATSAPP_VERIFY_TOKEN,
      'hub.challenge': 'challenge-from-meta',
    });

    expect(response.status).toBe(200);
    expect(response.text).toBe('challenge-from-meta');
    expect(response.headers['content-type']).toMatch(/text\/plain/);
  });

  it('ignores a signed Meta webhook while Evolution is the provider', async () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '100000000000001' },
                messages: [
                  {
                    from: '5215500001111',
                    id: 'wamid.ignored-while-evolution',
                    type: 'text',
                    text: { body: 'hola' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const body = JSON.stringify(payload);
    const signature = `sha256=${createHmac('sha256', 'test-meta-app-secret').update(body).digest('hex')}`;
    const response = await request(app)
      .post('/webhooks/meta')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signature)
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ignored' });
    expect(sendTextMock).not.toHaveBeenCalled();

    const saved = await prisma.message.findUnique({
      where: { whatsappMessageId: 'wamid.ignored-while-evolution' },
      select: { id: true },
    });
    expect(saved).toBeNull();
  });

  it('offers days when reserving from the catalog card with one staff member', async () => {
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-catalog-detail' });

    const activeStaff = await prisma.staff.findMany({
      where: { businessId, isActive: true },
      select: { id: true },
    });
    const pausedIds = activeStaff.slice(1).map((person) => person.id);
    if (pausedIds.length > 0) {
      await prisma.staff.updateMany({
        where: { id: { in: pausedIds } },
        data: { isActive: false },
      });
    }

    let createdStaffId: string | null = null;
    if (activeStaff.length === 0) {
      const created = await prisma.staff.create({
        data: { businessId, name: 'Staff ficha', isActive: true, sortOrder: 0 },
        select: { id: true },
      });
      createdStaffId = created.id;
    }

    let product = await prisma.productService.findFirst({
      where: { businessId, isAvailable: true },
      select: { id: true, name: true, durationMinutes: true },
    });
    let createdProductId: string | null = null;
    if (product === null) {
      product = await prisma.productService.create({
        data: {
          businessId,
          name: 'Baño de prueba',
          price: 250,
          durationMinutes: 30,
          isAvailable: true,
        },
        select: { id: true, name: true, durationMinutes: true },
      });
      createdProductId = product.id;
    }

    const hourCount = await prisma.businessHour.count({ where: { businessId } });
    if (hourCount === 0) {
      await prisma.businessHour.createMany({
        data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          businessId,
          weekday,
          opensAt: '09:00',
          closesAt: '18:00',
        })),
      });
    }

    try {
      const customer = await prisma.customer.create({
        data: { businessId, phoneNumber: TEST_PHONE, name: 'Cliente Prueba' },
        select: { id: true },
      });
      await prisma.conversation.create({
        data: {
          businessId,
          customerId: customer.id,
          handoffStatus: 'BOT_HANDLING',
          flowStep: 'CATALOG_DETAIL',
          flowContext: {
            productServiceId: product.id,
            productName: product.name,
            durationMinutes: product.durationMinutes,
          },
          lastMessageAt: DateTime.utc().toJSDate(),
        },
      });

      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-catalog-detail', text: '1' }));

      expect(response.status).toBe(200);
      expect(sendTextMock).toHaveBeenCalledOnce();
      expect(sendTextMock.mock.calls[0]?.[0]?.text).toContain('elige un día');
    } finally {
      if (pausedIds.length > 0) {
        await prisma.staff.updateMany({
          where: { id: { in: pausedIds } },
          data: { isActive: true },
        });
      }
      if (createdStaffId !== null) {
        await prisma.staff.delete({ where: { id: createdStaffId } });
      }
      if (createdProductId !== null) {
        await prisma.productService.delete({ where: { id: createdProductId } });
      }
      if (hourCount === 0) {
        await prisma.businessHour.deleteMany({ where: { businessId } });
      }
    }
  });

  async function prepareBookingConfirmation(): Promise<{
    productId: string;
    staffId: string;
  }> {
    const owner = await prisma.user.findFirst({
      where: { businessId, role: 'OWNER' },
      select: { id: true },
    });
    if (!owner) {
      await prisma.user.create({
        data: {
          businessId,
          email: `booking-${businessId}@example.test`,
          passwordHash: 'not-used',
          name: 'Dueño',
          role: 'OWNER',
        },
      });
    }

    const product = await prisma.productService.create({
      data: {
        businessId,
        name: 'Corte aviso',
        price: 100,
        durationMinutes: 30,
        isAvailable: true,
      },
      select: { id: true, name: true },
    });
    const person = await prisma.staff.create({
      data: {
        businessId,
        name: 'Ana Aviso',
        isActive: true,
      },
      select: { id: true, name: true },
    });
    const startsAt = DateTime.fromObject(
      { year: 2027, month: 6, day: 7, hour: 11 },
      { zone: 'America/Mexico_City' },
    )
      .toUTC()
      .toISO();
    if (startsAt === null) {
      throw new Error('Fecha de prueba inválida');
    }

    const customer = await prisma.customer.create({
      data: {
        businessId,
        phoneNumber: TEST_PHONE,
        name: 'Cliente Prueba',
      },
      select: { id: true },
    });
    await prisma.conversation.create({
      data: {
        businessId,
        customerId: customer.id,
        handoffStatus: 'BOT_HANDLING',
        flowStep: 'BOOK_CONFIRM',
        flowContext: {
          productServiceId: product.id,
          productName: product.name,
          durationMinutes: 30,
          staffId: person.id,
          staffName: person.name,
          selectedDate: '2027-06-07',
          selectedSlotStartsAt: startsAt,
        },
        lastMessageAt: DateTime.utc().toJSDate(),
      },
    });

    return { productId: product.id, staffId: person.id };
  }

  async function removeBookingFixtures(productId: string, staffId: string): Promise<void> {
    await prisma.appointment.deleteMany({ where: { productServiceId: productId } });
    await prisma.productService.delete({ where: { id: productId } });
    await prisma.staff.delete({ where: { id: staffId } });
  }

  it('emails the owner once when a booking is confirmed', async () => {
    const fixtures = await prepareBookingConfirmation();
    const sendBooking = vi
      .spyOn(emailSender, 'sendAppointmentConfirmedEmail')
      .mockResolvedValue();
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-booking-1' });

    try {
      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-book-confirm', text: '1' }));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'processed' });
      expect(sendTextMock).toHaveBeenCalledOnce();
      expect(sendTextMock.mock.calls[0]?.[0]?.text).toContain('quedó agendada');
      expect(sendBooking).toHaveBeenCalledOnce();
      const notice = sendBooking.mock.calls[0]?.[0];
      expect(notice).toMatchObject({
        serviceName: 'Corte aviso',
        staffName: 'Ana Aviso',
      });
      expect(JSON.stringify(notice)).not.toContain(TEST_PHONE);

      const repeated = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-book-confirm', text: '1' }));
      expect(repeated.status).toBe(200);
      expect(repeated.body).toEqual({ status: 'duplicate' });
      expect(sendBooking).toHaveBeenCalledOnce();
    } finally {
      sendBooking.mockRestore();
      await removeBookingFixtures(fixtures.productId, fixtures.staffId);
    }
  });

  it('still confirms the booking to the customer when the owner email fails', async () => {
    const fixtures = await prepareBookingConfirmation();
    const sendBooking = vi
      .spyOn(emailSender, 'sendAppointmentConfirmedEmail')
      .mockRejectedValue(new Error('brevo down'));
    sendTextMock.mockResolvedValue({ whatsappMessageId: 'bot-booking-fail' });

    try {
      const response = await request(app)
        .post(`/webhooks/evolution/${WEBHOOK_SECRET}`)
        .send(textPayload({ messageId: 'msg-book-email-fail', text: '1' }));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'processed' });
      expect(sendBooking).toHaveBeenCalledOnce();
      expect(sendTextMock).toHaveBeenCalledOnce();
      expect(sendTextMock.mock.calls[0]?.[0]?.text).toContain('quedó agendada');

      const saved = await prisma.appointment.count({
        where: { productServiceId: fixtures.productId, status: 'CONFIRMED' },
      });
      expect(saved).toBe(1);
    } finally {
      sendBooking.mockRestore();
      await removeBookingFixtures(fixtures.productId, fixtures.staffId);
    }
  });
});
