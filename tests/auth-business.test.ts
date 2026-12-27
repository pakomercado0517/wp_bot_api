import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { routeMessage } from '../src/bot/router.js';
import { emailSender } from '../src/lib/email/email-sender.js';
import { prisma } from '../src/lib/prisma.js';
import { registerSchema, type AuthTokenResponse } from '../src/types/auth.js';
import { updateBusinessSchema, type BusinessSettings } from '../src/types/business.js';
import { createInviteToken } from './helpers/register.js';

const app = createApp();
const RUN_ID = DateTime.utc().toFormat('yyyyMMddHHmmssSSS');
const createdBusinessIds: string[] = [];

afterAll(async () => {
  if (createdBusinessIds.length > 0) {
    await prisma.business.deleteMany({
      where: { id: { in: createdBusinessIds } },
    });
  }
});

describe('register & business schemas', () => {
  it('applies default timezone and allows omitting evolutionInstanceName', () => {
    const parsed = registerSchema.parse({
      inviteToken: 'invite-token',
      email: 'test@example.com',
      password: 'Password1',
      name: 'Ana',
      businessName: 'Barbería Centro',
    });

    expect(parsed.timezone).toBe('America/Mexico_City');
    expect(parsed.evolutionInstanceName).toBeUndefined();
  });

  it('rejects invalid IANA timezone in register and business update', () => {
    const reg = registerSchema.safeParse({
      inviteToken: 'invite-token',
      email: 'test@example.com',
      password: 'Password1',
      name: 'Ana',
      businessName: 'Barbería Centro',
      timezone: 'Invalid/Zone',
    });
    expect(reg.success).toBe(false);

    const upd = updateBusinessSchema.safeParse({
      timezone: 'Mars/Olympus',
    });
    expect(upd.success).toBe(false);
  });

  it('normalizes null to empty string for address and mapsUrl', () => {
    const parsed = updateBusinessSchema.parse({
      address: null,
      mapsUrl: null,
      timezone: 'America/Bogota',
    });

    expect(parsed.address).toBe('');
    expect(parsed.mapsUrl).toBe('');
    expect(parsed.timezone).toBe('America/Bogota');
  });

  it('omits empty address and mapsUrl in bot FAQ reply', () => {
    const result = routeMessage({
      botActive: true,
      handoffStatus: 'BOT_HANDLING',
      step: 'MENU',
      context: {},
      text: '3',
      business: {
        name: 'Test',
        timezone: 'America/Mexico_City',
        welcomeMessage: 'Hola',
        bookingConfirmationNote: '',
        address: '',
        mapsUrl: '',
        paymentMethods: 'Efectivo',
        hours: [],
      },
      products: [],
      staff: [],
    });

    expect(result.reply).not.toContain('*Dirección*');
    expect(result.reply).not.toContain('*Mapa*');
    expect(result.reply).toContain('Pagos: Efectivo');
  });
});

describe('register & business endpoints', () => {
  it('registers without timezone/evolutionInstanceName and allows clearing address/mapsUrl', async () => {
    const inviteToken = await createInviteToken(app);
    const registerRes = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken,
        email: `minimal-${RUN_ID}@example.test`,
        password: 'Password1',
        name: 'Ana Pérez',
        businessName: 'Barbería Centro',
      });

    expect(registerRes.status).toBe(201);
    const auth = registerRes.body as AuthTokenResponse;
    createdBusinessIds.push(auth.user.businessId);

    const getRes = await request(app)
      .get('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`);

    expect(getRes.status).toBe(200);
    const initial = getRes.body as BusinessSettings;
    expect(initial.timezone).toBe('America/Mexico_City');
    expect(initial.isBotActive).toBe(false);
    expect(initial.handoffTimeoutMinutes).toBe(45);
    expect(initial.evolutionInstanceName).toMatch(/^barberia-centro-[0-9a-f]{4}$/);
    expect(initial.hours).toEqual([]);

    const staff = await prisma.staff.findMany({
      where: { businessId: auth.user.businessId },
      select: { name: true, isActive: true },
    });
    expect(staff).toEqual([{ name: 'Ana Pérez', isActive: true }]);

    const patchRes = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({
        timezone: 'America/Monterrey',
        address: null,
        mapsUrl: '',
      });

    expect(patchRes.status).toBe(200);
    const updated = patchRes.body as BusinessSettings;
    expect(updated.timezone).toBe('America/Monterrey');
    expect(updated.address).toBe('');
    expect(updated.mapsUrl).toBe('');

    const timeoutRes = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({ handoffTimeoutMinutes: 45 });

    expect(timeoutRes.status).toBe(200);
    expect((timeoutRes.body as BusinessSettings).handoffTimeoutMinutes).toBe(45);

    const tooLow = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({ handoffTimeoutMinutes: 29 });
    expect(tooLow.status).toBe(400);
    expect((tooLow.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const tooHigh = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({ handoffTimeoutMinutes: 61 });
    expect(tooHigh.status).toBe(400);
    expect((tooHigh.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );

    const cleanupRes = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({ cleanupMinutes: 10 });
    expect(cleanupRes.status).toBe(200);
    expect((cleanupRes.body as BusinessSettings).cleanupMinutes).toBe(10);

    const negativeCleanup = await request(app)
      .patch('/api/business')
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .send({ cleanupMinutes: -1 });
    expect(negativeCleanup.status).toBe(400);
    expect((negativeCleanup.body as { error: { code: string } }).error.code).toBe(
      'VALIDATION_ERROR',
    );
  });

  it('supports refresh token rotation, logout, email verification and password reset', async () => {
    let capturedVerifyToken = '';
    const verifySpy = vi
      .spyOn(emailSender, 'sendVerificationEmail')
      .mockImplementation(async (input) => {
        capturedVerifyToken = input.token;
      });

    let capturedResetToken = '';
    const resetSpy = vi
      .spyOn(emailSender, 'sendPasswordResetEmail')
      .mockImplementation(async (input) => {
        capturedResetToken = input.token;
      });

    const email = `phase2-${RUN_ID}@example.test`;
    const inviteToken = await createInviteToken(app);
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        inviteToken,
        email,
        password: 'Password1',
        name: 'Carlos',
        businessName: 'Estética Norte',
      });

    expect(regRes.status).toBe(201);
    const regBody = regRes.body as AuthTokenResponse;
    createdBusinessIds.push(regBody.user.businessId);
    expect(regBody.refreshToken).toBeTruthy();
    expect(regBody.user.emailVerified).toBe(false);
    expect(capturedVerifyToken).toBeTruthy();

    // Verify email
    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: capturedVerifyToken });
    expect(verifyRes.status).toBe(200);

    const meRes = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${regBody.accessToken}`);
    expect(meRes.status).toBe(200);
    expect((meRes.body as { emailVerified: boolean }).emailVerified).toBe(true);

    // Refresh token rotation
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: regBody.refreshToken });
    expect(refreshRes.status).toBe(200);
    const refreshed = refreshRes.body as AuthTokenResponse;
    expect(refreshed.refreshToken).not.toBe(regBody.refreshToken);

    // Old refresh token is now invalid
    const reusedRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: regBody.refreshToken });
    expect(reusedRes.status).toBe(401);

    // Forgot & reset password
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);
    expect(capturedResetToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: capturedResetToken, password: 'NewPassword2' });
    expect(resetRes.status).toBe(200);

    // Active refresh token was revoked on password reset
    const afterResetRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshed.refreshToken });
    expect(afterResetRefresh.status).toBe(401);

    // Login with new password + logout
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email, password: 'NewPassword2' });
    expect(loginRes.status).toBe(200);
    const loggedIn = loginRes.body as AuthTokenResponse;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken: loggedIn.refreshToken });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRefresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: loggedIn.refreshToken });
    expect(afterLogoutRefresh.status).toBe(401);

    verifySpy.mockRestore();
    resetSpy.mockRestore();
  });

  it('changes the login email only after the new inbox confirms the link', async () => {
    const emailApp = createApp();
    const email = `change-${RUN_ID}@example.test`;
    const nextEmail = `change-next-${RUN_ID}@example.test`;
    const takenEmail = `change-taken-${RUN_ID}@example.test`;
    const password = 'Password1';

    const takenInvite = await createInviteToken(emailApp);
    const taken = await request(emailApp)
      .post('/api/auth/register')
      .send({
        inviteToken: takenInvite,
        email: takenEmail,
        password,
        name: 'Ocupado',
        businessName: 'Negocio Ocupado',
      });
    expect(taken.status).toBe(201);
    createdBusinessIds.push((taken.body as AuthTokenResponse).user.businessId);

    let firstToken = '';
    let secondToken = '';
    const changeSpy = vi
      .spyOn(emailSender, 'sendEmailChangeEmail')
      .mockImplementation(async (input) => {
        if (firstToken.length === 0) {
          firstToken = input.token;
          return;
        }
        secondToken = input.token;
      });

    const changeInvite = await createInviteToken(emailApp);
    const regRes = await request(emailApp)
      .post('/api/auth/register')
      .send({
        inviteToken: changeInvite,
        email,
        password,
        name: 'Ana',
        businessName: 'Negocio Cambio',
      });
    expect(regRes.status).toBe(201);
    const registered = regRes.body as AuthTokenResponse;
    createdBusinessIds.push(registered.user.businessId);

    const wrongPassword = await request(emailApp)
      .post('/api/users/email')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ email: nextEmail, password: 'WrongPass1' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toMatchObject({
      error: { code: 'INVALID_CREDENTIALS' },
    });

    const stillSame = await prisma.user.findUnique({
      where: { id: registered.user.id },
      select: { email: true, pendingEmail: true },
    });
    expect(stillSame).toEqual({ email, pendingEmail: null });

    const takenRes = await request(emailApp)
      .post('/api/users/email')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ email: takenEmail, password });
    expect(takenRes.status).toBe(409);
    expect(takenRes.body).toMatchObject({ error: { code: 'EMAIL_TAKEN' } });

    const requested = await request(emailApp)
      .post('/api/users/email')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ email: nextEmail, password });
    expect(requested.status).toBe(200);
    expect(firstToken).toBeTruthy();

    const pending = await request(emailApp)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${registered.accessToken}`);
    expect(pending.status).toBe(200);
    expect(pending.body).toMatchObject({ email, pendingEmail: nextEmail });

    const loginStillOld = await request(emailApp)
      .post('/api/auth/login')
      .send({ email, password });
    expect(loginStillOld.status).toBe(200);

    const replaced = await request(emailApp)
      .post('/api/users/email')
      .set('Authorization', `Bearer ${registered.accessToken}`)
      .send({ email: `change-final-${RUN_ID}@example.test`, password });
    expect(replaced.status).toBe(200);
    expect(secondToken).toBeTruthy();
    expect(secondToken).not.toBe(firstToken);

    const stale = await request(emailApp)
      .post('/api/auth/confirm-email-change')
      .send({ token: firstToken });
    expect(stale.status).toBe(400);
    expect(stale.body).toMatchObject({ error: { code: 'INVALID_ACTION_TOKEN' } });

    const confirmed = await request(emailApp)
      .post('/api/auth/confirm-email-change')
      .send({ token: secondToken });
    expect(confirmed.status).toBe(200);

    const loginNew = await request(emailApp)
      .post('/api/auth/login')
      .send({ email: `change-final-${RUN_ID}@example.test`, password });
    expect(loginNew.status).toBe(200);
    expect((loginNew.body as AuthTokenResponse).user.emailVerified).toBe(true);
    expect((loginNew.body as AuthTokenResponse).user.pendingEmail).toBeNull();

    const loginOld = await request(emailApp)
      .post('/api/auth/login')
      .send({ email, password });
    expect(loginOld.status).toBe(401);

    changeSpy.mockRestore();
  });
});
