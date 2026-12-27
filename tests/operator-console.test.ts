import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import {
  evolutionInstanceExists,
  getEvolutionConnectionState,
} from '../src/lib/whatsapp/evolution-instance.js';
import type { BusinessSettings } from '../src/types/business.js';
import type { CatalogItem } from '../src/types/catalog.js';
import type { OperatorBusinessListItem } from '../src/types/operator.js';
import type { StaffMember } from '../src/types/staff.js';
import { registerWithInvite } from './helpers/register.js';

vi.mock('../src/lib/whatsapp/evolution-instance.js', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/whatsapp/evolution-instance.js')>(
    '../src/lib/whatsapp/evolution-instance.js',
  );
  return {
    ...actual,
    evolutionInstanceExists: vi.fn(),
    getEvolutionConnectionState: vi.fn(),
  };
});

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const existsMock = vi.mocked(evolutionInstanceExists);
const stateMock = vi.mocked(getEvolutionConnectionState);

describe('operator console', () => {
  let businessId: string;

  beforeAll(async () => {
    const registered = await registerWithInvite(app, {
      email: `operator-console-${RUN_ID}@example.test`,
      password: 'Password1',
      name: 'Ana',
      businessName: 'Negocio Consola',
      timezone: 'America/Mexico_City',
      evolutionInstanceName: `operator-console-${RUN_ID}`,
    });
    businessId = registered.user.businessId;
  });

  afterAll(async () => {
    if (businessId) {
      await prisma.business.delete({ where: { id: businessId } });
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects console routes without the operator key', async () => {
    const response = await request(app).get('/api/operator/businesses');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('lists businesses and returns 404 for a missing one', async () => {
    const list = await request(app)
      .get('/api/operator/businesses')
      .set('X-Operator-Key', OPERATOR_KEY);

    expect(list.status).toBe(200);
    const items = list.body as OperatorBusinessListItem[];
    expect(items.some((item) => item.id === businessId)).toBe(true);

    const missing = await request(app)
      .get('/api/operator/businesses/negocio-inexistente')
      .set('X-Operator-Key', OPERATOR_KEY);

    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({
      error: { code: 'BUSINESS_NOT_FOUND' },
    });
  });

  it('updates hours, imports catalog, adds staff and toggles the bot', async () => {
    const hours = await request(app)
      .patch(`/api/operator/businesses/${businessId}`)
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({
        hours: [{ weekday: 1, opensAt: '10:00', closesAt: '19:00' }],
      });

    expect(hours.status).toBe(200);
    expect((hours.body as BusinessSettings).hours).toHaveLength(1);

    const imported = await request(app)
      .post(`/api/operator/businesses/${businessId}/catalog/import`)
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({
        items: [
          {
            name: 'Corte',
            price: 250,
            durationMinutes: 30,
          },
        ],
      });

    expect(imported.status).toBe(201);
    expect((imported.body as CatalogItem[])[0]?.name).toBe('Corte');

    const staff = await request(app)
      .post(`/api/operator/businesses/${businessId}/staff`)
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ name: 'Luis' });

    expect(staff.status).toBe(201);
    expect((staff.body as StaffMember).name).toBe('Luis');

    const bot = await request(app)
      .patch(`/api/operator/businesses/${businessId}/bot`)
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({ isBotActive: true });

    expect(bot.status).toBe(200);
    expect(bot.body).toMatchObject({ id: businessId, isBotActive: true });
  });

  it('returns WhatsApp status without a QR', async () => {
    existsMock.mockResolvedValue(true);
    stateMock.mockResolvedValue('close');

    const response = await request(app)
      .get(`/api/operator/businesses/${businessId}/whatsapp`)
      .set('X-Operator-Key', OPERATOR_KEY);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      state: 'close',
      qr: null,
    });
  });
});
