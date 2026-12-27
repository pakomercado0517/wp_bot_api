import request from 'supertest';
import type { Express } from 'express';
import { expect } from 'vitest';
import type { AuthTokenResponse } from '../../src/types/auth.js';
import type { RegistrationInviteResponse } from '../../src/types/operator.js';

const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';

export async function createInviteToken(app: Express): Promise<string> {
  const response = await request(app)
    .post('/api/operator/invites')
    .set('X-Operator-Key', OPERATOR_KEY);

  expect(response.status).toBe(201);
  const body = response.body as RegistrationInviteResponse;
  const inviteUrl = new URL(body.inviteUrl);
  const token = inviteUrl.searchParams.get('invite');
  if (!token) {
    throw new Error('La invitación no trajo token');
  }
  return token;
}

export async function registerWithInvite(
  app: Express,
  body: {
    email: string;
    password: string;
    name: string;
    businessName: string;
    timezone?: string;
    evolutionInstanceName?: string;
  },
): Promise<AuthTokenResponse> {
  const inviteToken = await createInviteToken(app);
  const response = await request(app)
    .post('/api/auth/register')
    .send({ ...body, inviteToken });

  expect(response.status).toBe(201);
  return response.body as AuthTokenResponse;
}
