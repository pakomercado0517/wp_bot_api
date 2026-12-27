import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import type { AuthTokenResponse } from '../src/types/auth.js';
import { createInviteToken } from './helpers/register.js';
import { hashInviteToken } from '../src/modules/operator/invite.js';

const app = createApp();
const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const createdBusinessIds: string[] = [];

afterAll(async () => {
  if (createdBusinessIds.length > 0) {
    await prisma.business.deleteMany({
      where: { id: { in: createdBusinessIds } },
    });
  }
});

describe('registration invites', () => {
  it('rejects invite creation without the operator key', async () => {
    const response = await request(app).post('/api/operator/invites');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('creates an invite with the operator key', async () => {
    const response = await request(app)
      .post('/api/operator/invites')
      .set('X-Operator-Key', OPERATOR_KEY);

    expect(response.status).toBe(201);
    expect(response.body.inviteUrl).toContain('/alta?invite=');
    expect(response.body.expiresAt).toBeTruthy();
  });

  it('rejects register without a valid invite', async () => {
    const missing = await request(app)
      .post('/api/auth/register')
      .send({
        email: `invite-missing-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana',
        businessName: 'Sin Invite',
      });
    expect(missing.status).toBe(400);
    expect(missing.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });

    const invalid = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken: 'token-que-no-existe',
        email: `invite-invalid-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana',
        businessName: 'Invite Inválido',
      });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({
      error: { code: 'INVALID_INVITE' },
    });
  });

  it('rejects an expired invite', async () => {
    const rawToken = `expired-${RUN_ID}`;
    await prisma.registrationInvite.create({
      data: {
        tokenHash: hashInviteToken(rawToken),
        expiresAt: DateTime.utc().minus({ hours: 1 }).toJSDate(),
      },
    });

    const response = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken: rawToken,
        email: `invite-expired-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana',
        businessName: 'Invite Vencido',
      });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: { code: 'INVALID_INVITE' },
    });
  });

  it('consumes the invite on register and rejects reuse', async () => {
    const inviteToken = await createInviteToken(app);
    const first = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken,
        email: `invite-once-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana',
        businessName: 'Invite Único',
      });

    expect(first.status).toBe(201);
    createdBusinessIds.push((first.body as AuthTokenResponse).user.businessId);

    const reused = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken,
        email: `invite-reuse-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Luis',
        businessName: 'Invite Reusado',
      });

    expect(reused.status).toBe(400);
    expect(reused.body).toMatchObject({
      error: { code: 'INVALID_INVITE' },
    });
  });
});
