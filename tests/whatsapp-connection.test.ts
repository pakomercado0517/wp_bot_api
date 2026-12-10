import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { prisma } from '../src/lib/prisma.js';
import {
  connectEvolutionInstance,
  createEvolutionInstance,
  evolutionInstanceExists,
  getEvolutionConnectionState,
  setEvolutionWebhook,
} from '../src/lib/whatsapp/evolution-instance.js';

vi.mock('../src/lib/whatsapp/evolution-instance.js', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/whatsapp/evolution-instance.js')>(
    '../src/lib/whatsapp/evolution-instance.js',
  );
  return {
    ...actual,
    evolutionInstanceExists: vi.fn(),
    createEvolutionInstance: vi.fn(),
    setEvolutionWebhook: vi.fn(),
    getEvolutionConnectionState: vi.fn(),
    connectEvolutionInstance: vi.fn(),
  };
});

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const INSTANCE_NAME = `qr-test-${Date.now()}`;
const existsMock = vi.mocked(evolutionInstanceExists);
const createMock = vi.mocked(createEvolutionInstance);
const webhookMock = vi.mocked(setEvolutionWebhook);
const stateMock = vi.mocked(getEvolutionConnectionState);
const connectMock = vi.mocked(connectEvolutionInstance);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/operator/whatsapp/connection', () => {
  let businessId: string;

  afterAll(async () => {
    if (businessId) {
      await prisma.business.delete({ where: { id: businessId } });
    }
  });

  it('rejects a missing operator key', async () => {
    const response = await request(app)
      .post('/api/operator/whatsapp/connection')
      .send({ businessId: 'negocio' });

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
    expect(existsMock).not.toHaveBeenCalled();
  });

  it('returns 404 when the business does not exist', async () => {
    const response = await request(app)
      .post('/api/operator/whatsapp/connection')
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ businessId: 'negocio-inexistente' });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: { code: 'BUSINESS_NOT_FOUND' },
    });
    expect(existsMock).not.toHaveBeenCalled();
  });

  it('returns the QR when the instance still needs a scan', async () => {
    const business = await prisma.business.create({
      data: {
        name: 'QR Test',
        timezone: 'America/Mexico_City',
        evolutionInstanceName: INSTANCE_NAME,
        welcomeMessage: 'Hola',
        address: '',
        mapsUrl: '',
        paymentMethods: 'Efectivo',
      },
      select: { id: true },
    });
    businessId = business.id;

    existsMock.mockResolvedValue(false);
    createMock.mockResolvedValue('data:image/png;base64,nuevo');
    stateMock.mockResolvedValue('connecting');

    const response = await request(app)
      .post('/api/operator/whatsapp/connection')
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ businessId });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: INSTANCE_NAME,
      state: 'connecting',
      qr: 'data:image/png;base64,nuevo',
    });
    expect(createMock).toHaveBeenCalledWith(
      INSTANCE_NAME,
      `http://api.test/webhooks/evolution/${process.env.WEBHOOK_SECRET ?? ''}`,
    );
    expect(webhookMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('returns no QR when the number is already connected', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('open');
    webhookMock.mockResolvedValue(undefined);

    const response = await request(app)
      .post('/api/operator/whatsapp/connection')
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ businessId });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: INSTANCE_NAME,
      state: 'open',
      qr: null,
    });
    expect(webhookMock).toHaveBeenCalledOnce();
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('asks Evolution for a new QR when the instance already exists', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('close');
    connectMock.mockResolvedValue('data:image/png;base64,otro');

    const response = await request(app)
      .post('/api/operator/whatsapp/connection')
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ businessId });

    expect(response.status).toBe(200);
    expect(response.body.qr).toBe('data:image/png;base64,otro');
    expect(response.body.state).toBe('close');
    expect(connectMock).toHaveBeenCalledWith(INSTANCE_NAME);
  });
});

describe('panel WhatsApp connection', () => {
  const instanceName = `qr-panel-${Date.now()}`;
  let businessId: string;
  let accessToken: string;

  beforeAll(async () => {
    const business = await prisma.business.create({
      data: {
        name: 'QR Panel',
        timezone: 'America/Mexico_City',
        evolutionInstanceName: instanceName,
        welcomeMessage: 'Hola',
        address: '',
        mapsUrl: '',
        paymentMethods: 'Efectivo',
      },
      select: { id: true },
    });
    businessId = business.id;
    const passwordHash = await bcrypt.hash('TestPass123', 12);
    const user = await prisma.user.create({
      data: {
        businessId,
        email: `qr-panel-${Date.now()}@example.test`,
        passwordHash,
        name: 'Dueño QR',
        emailVerifiedAt: DateTime.utc().toJSDate(),
      },
      select: { id: true },
    });
    accessToken = jwt.sign({ sub: user.id }, env.JWT_SECRET, { expiresIn: '15m' });
  });

  afterAll(async () => {
    if (businessId) {
      await prisma.business.delete({ where: { id: businessId } });
    }
  });

  it('rejects status and reconnect without a token', async () => {
    const status = await request(app).get('/api/business/whatsapp');
    const reconnect = await request(app).post('/api/business/whatsapp/connection');

    expect(status.status).toBe(401);
    expect(status.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    expect(reconnect.status).toBe(401);
    expect(reconnect.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    expect(existsMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('reports a closed session without asking for a QR', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('close');

    const response = await request(app)
      .get('/api/business/whatsapp')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: instanceName,
      state: 'close',
      qr: null,
    });
    expect(connectMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
    expect(webhookMock).not.toHaveBeenCalled();
  });

  it('reports close when Evolution has no instance yet', async () => {
    existsMock.mockResolvedValue(false);

    const response = await request(app)
      .get('/api/business/whatsapp')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: instanceName,
      state: 'close',
      qr: null,
    });
    expect(stateMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
  });

  it('returns a QR when the owner asks to reconnect', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('close');
    webhookMock.mockResolvedValue(undefined);
    connectMock.mockResolvedValue('data:image/png;base64,panel');

    const response = await request(app)
      .post('/api/business/whatsapp/connection')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: instanceName,
      state: 'close',
      qr: 'data:image/png;base64,panel',
    });
    expect(connectMock).toHaveBeenCalledWith(instanceName);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('returns no QR when the owner is already connected', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('open');
    webhookMock.mockResolvedValue(undefined);

    const response = await request(app)
      .post('/api/business/whatsapp/connection')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      evolutionInstanceName: instanceName,
      state: 'open',
      qr: null,
    });
    expect(connectMock).not.toHaveBeenCalled();
  });
});
