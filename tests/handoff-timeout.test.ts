import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { runHandoffTimeouts } from '../src/jobs/handoff-timeout.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const NOW = DateTime.fromISO('2026-06-01T18:00:00.000Z', { zone: 'utc' });

describe('handoff timeout sweep', () => {
  let businessId: string;

  afterAll(async () => {
    if (businessId !== undefined) {
      await prisma.business.deleteMany({ where: { id: businessId } });
    }
  });

  it('returns an expired human chat and leaves a recent one', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .set('X-Operator-Key', OPERATOR_KEY)
      .send({
        email: `handoff-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana',
        businessName: 'Negocio Handoff',
        timezone: 'America/Mexico_City',
        evolutionInstanceName: `handoff-${RUN_ID}`,
      });

    expect(response.status).toBe(201);
    businessId = (response.body as AuthTokenResponse).user.businessId;

    await prisma.business.update({
      where: { id: businessId },
      data: { handoffTimeoutMinutes: 45 },
    });

    const expiredCustomer = await prisma.customer.create({
      data: {
        businessId,
        phoneNumber: `521555${RUN_ID.slice(-7)}1`,
        name: 'Viejo',
      },
      select: { id: true },
    });
    const recentCustomer = await prisma.customer.create({
      data: {
        businessId,
        phoneNumber: `521555${RUN_ID.slice(-7)}2`,
        name: 'Reciente',
      },
      select: { id: true },
    });

    const expired = await prisma.conversation.create({
      data: {
        businessId,
        customerId: expiredCustomer.id,
        handoffStatus: 'HUMAN_HANDLING',
        flowStep: 'MENU',
        lastMessageAt: NOW.minus({ minutes: 46 }).toJSDate(),
      },
      select: { id: true },
    });
    const recent = await prisma.conversation.create({
      data: {
        businessId,
        customerId: recentCustomer.id,
        handoffStatus: 'HUMAN_HANDLING',
        flowStep: 'BOOK_DATE',
        lastMessageAt: NOW.minus({ minutes: 10 }).toJSDate(),
      },
      select: { id: true },
    });

    await runHandoffTimeouts(NOW);

    const stored = await prisma.conversation.findMany({
      where: { id: { in: [expired.id, recent.id] } },
      select: { id: true, handoffStatus: true, flowStep: true },
    });
    const byId = new Map(stored.map((row) => [row.id, row]));

    expect(byId.get(expired.id)?.handoffStatus).toBe('BOT_HANDLING');
    expect(byId.get(expired.id)?.flowStep).toBe('MENU');
    expect(byId.get(recent.id)?.handoffStatus).toBe('HUMAN_HANDLING');
    expect(byId.get(recent.id)?.flowStep).toBe('BOOK_DATE');
  });
});
