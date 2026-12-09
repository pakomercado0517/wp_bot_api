import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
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
