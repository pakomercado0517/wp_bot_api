import { createHash, randomBytes } from 'node:crypto';
import { DateTime } from 'luxon';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import type { RegistrationInviteResponse } from '../../types/operator.js';

const INVITE_DAYS = 7;

export function hashInviteToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function generateInviteToken(): string {
  return randomBytes(32).toString('hex');
}

export function inviteUrlForToken(rawToken: string): string {
  const base = env.PANEL_URL.replace(/\/$/, '');
  return `${base}/alta?invite=${encodeURIComponent(rawToken)}`;
}

export async function createRegistrationInviteService(): Promise<RegistrationInviteResponse> {
  const rawToken = generateInviteToken();
  const expiresAt = DateTime.utc().plus({ days: INVITE_DAYS }).toJSDate();

  await prisma.registrationInvite.create({
    data: {
      tokenHash: hashInviteToken(rawToken),
      expiresAt,
    },
  });

  logger.info('Invitación de registro creada');
  return {
    inviteUrl: inviteUrlForToken(rawToken),
    expiresAt,
  };
}
