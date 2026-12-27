import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { DateTime } from 'luxon';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { emailSender } from '../../lib/email/email-sender.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import { hashInviteToken } from '../operator/invite.js';
import type {
  AuthTokenResponse,
  AuthUser,
  ForgotPasswordBody,
  LoginBody,
  LogoutBody,
  MessageResponse,
  RefreshBody,
  RegisterBody,
  ResendVerificationBody,
  ResetPasswordBody,
  VerifyEmailBody,
  ChangeEmailBody,
} from '../../types/auth.js';

const userSelect = {
  id: true,
  businessId: true,
  email: true,
  name: true,
  role: true,
  emailVerifiedAt: true,
  pendingEmail: true,
} as const;

type SelectedUser = {
  id: string;
  businessId: string;
  email: string;
  name: string;
  role: AuthUser['role'];
  emailVerifiedAt: Date | null;
  pendingEmail: string | null;
};

const REFRESH_TOKEN_DAYS = 30;
const EMAIL_VERIFICATION_HOURS = 24;
const PASSWORD_RESET_HOURS = 1;

const DEFAULT_WELCOME_MESSAGE = '¡Hola! Bienvenido.';
const DEFAULT_ADDRESS = 'Dirección pendiente de configurar';
const DEFAULT_MAPS_URL = 'https://maps.google.com';
const DEFAULT_PAYMENT_METHODS = 'Efectivo y transferencia';

/** Hash bcrypt precomputado para igualar timing cuando el email no existe. */
const DUMMY_PASSWORD_HASH =
  '$2b$12$fTirehxwcIccOWO3784OZep.Z/GwOCH94qDFZukOGRZNTkHHtCXKq';

function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '15m',
  });
}

function toAuthUser(user: SelectedUser): AuthUser {
  return {
    id: user.id,
    businessId: user.businessId,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    pendingEmail: user.pendingEmail,
  };
}

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function generateOpaqueToken(): string {
  return randomBytes(32).toString('hex');
}

async function issueSessionTokens(user: AuthUser): Promise<AuthTokenResponse> {
  const rawRefreshToken = generateOpaqueToken();
  const expiresAt = DateTime.utc().plus({ days: REFRESH_TOKEN_DAYS }).toJSDate();

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt,
    },
  });

  return {
    accessToken: signAccessToken(user.id),
    refreshToken: rawRefreshToken,
    user,
  };
}

function generateEvolutionInstanceName(businessName: string): string {
  const slug = businessName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  const base = slug.length > 0 ? slug : 'negocio';
  const suffix = randomBytes(2).toString('hex');
  return `${base}-${suffix}`;
}

function mapUniqueConstraintError(err: Prisma.PrismaClientKnownRequestError): never {
  const target = err.meta?.target;
  const fields = Array.isArray(target)
    ? target.map(String)
    : typeof target === 'string'
      ? [target]
      : [];

  if (fields.some((field) => field.includes('email'))) {
    throw new AppError('El email ya está registrado', 409, 'EMAIL_TAKEN');
  }

  if (fields.some((field) => field.includes('evolution_instance_name') || field.includes('evolutionInstanceName'))) {
    throw new AppError(
      'El nombre de instancia de Evolution ya está en uso',
      409,
      'EVOLUTION_INSTANCE_TAKEN',
    );
  }

  throw new AppError('Conflicto de datos únicos', 409, 'CONFLICT');
}

export async function registerService(
  input: RegisterBody,
): Promise<AuthTokenResponse> {
  const passwordHash = await bcrypt.hash(input.password, 12);
  const inviteTokenHash = hashInviteToken(input.inviteToken);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const now = DateTime.utc().toJSDate();
      const consumed = await tx.registrationInvite.updateMany({
        where: {
          tokenHash: inviteTokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw new AppError(
          'La invitación no es válida o ya se usó',
          400,
          'INVALID_INVITE',
        );
      }

      const business = await tx.business.create({
        data: {
          name: input.businessName,
          timezone: input.timezone,
          isBotActive: false,
          evolutionInstanceName:
            input.evolutionInstanceName ??
            generateEvolutionInstanceName(input.businessName),
          welcomeMessage: DEFAULT_WELCOME_MESSAGE,
          address: DEFAULT_ADDRESS,
          mapsUrl: DEFAULT_MAPS_URL,
          paymentMethods: DEFAULT_PAYMENT_METHODS,
        },
        select: { id: true },
      });

      await tx.staff.create({
        data: {
          businessId: business.id,
          name: input.name,
          isActive: true,
          sortOrder: 0,
        },
      });

      return tx.user.create({
        data: {
          businessId: business.id,
          email: input.email,
          passwordHash,
          name: input.name,
          role: 'OWNER',
        },
        select: userSelect,
      });
    });

    const authUser = toAuthUser(user);
    const rawVerifyToken = generateOpaqueToken();
    await prisma.authActionToken.create({
      data: {
        userId: authUser.id,
        type: 'EMAIL_VERIFICATION',
        tokenHash: hashToken(rawVerifyToken),
        expiresAt: DateTime.utc().plus({ hours: EMAIL_VERIFICATION_HOURS }).toJSDate(),
      },
    });

    try {
      await emailSender.sendVerificationEmail({
        to: authUser.email,
        name: authUser.name,
        token: rawVerifyToken,
      });
    } catch (emailErr) {
      logger.error({ err: emailErr, userId: authUser.id }, 'Fallo al enviar correo de verificación');
    }

    logger.info({ userId: authUser.id, businessId: authUser.businessId }, 'Usuario registrado');
    return issueSessionTokens(authUser);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      mapUniqueConstraintError(err);
    }
    throw err;
  }
}

export async function loginService(input: LoginBody): Promise<AuthTokenResponse> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      ...userSelect,
      passwordHash: true,
    },
  });

  const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  const passwordMatches = await bcrypt.compare(input.password, passwordHash);

  if (!user || !passwordMatches) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  const authUser = toAuthUser(user);

  logger.info({ userId: authUser.id, businessId: authUser.businessId }, 'Login exitoso');
  return issueSessionTokens(authUser);
}

export async function refreshService(
  input: RefreshBody,
): Promise<AuthTokenResponse> {
  const tokenHash = hashToken(input.refreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      user: { select: userSelect },
    },
  });

  const now = DateTime.utc();
  if (
    !existing ||
    existing.revokedAt !== null ||
    DateTime.fromJSDate(existing.expiresAt, { zone: 'utc' }) <= now
  ) {
    throw new AppError('Refresh token inválido o expirado', 401, 'INVALID_REFRESH_TOKEN');
  }

  const rawRefreshToken = generateOpaqueToken();
  const nextExpiresAt = now.plus({ days: REFRESH_TOKEN_DAYS }).toJSDate();

  await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: now.toJSDate() },
    });
    await tx.refreshToken.create({
      data: {
        userId: existing.user.id,
        tokenHash: hashToken(rawRefreshToken),
        expiresAt: nextExpiresAt,
      },
    });
  });

  const authUser = toAuthUser(existing.user);
  return {
    accessToken: signAccessToken(authUser.id),
    refreshToken: rawRefreshToken,
    user: authUser,
  };
}

export async function logoutService(
  input: LogoutBody,
): Promise<MessageResponse> {
  await prisma.refreshToken.updateMany({
    where: {
      tokenHash: hashToken(input.refreshToken),
      revokedAt: null,
    },
    data: { revokedAt: DateTime.utc().toJSDate() },
  });

  return { message: 'Sesión cerrada' };
}

export async function forgotPasswordService(
  input: ForgotPasswordBody,
): Promise<MessageResponse> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, name: true },
  });

  if (user) {
    const rawToken = generateOpaqueToken();
    await prisma.authActionToken.create({
      data: {
        userId: user.id,
        type: 'PASSWORD_RESET',
        tokenHash: hashToken(rawToken),
        expiresAt: DateTime.utc().plus({ hours: PASSWORD_RESET_HOURS }).toJSDate(),
      },
    });

    try {
      await emailSender.sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        token: rawToken,
      });
    } catch (emailErr) {
      logger.error({ err: emailErr, userId: user.id }, 'Fallo al enviar correo de recuperación');
    }
  }

  return {
    message: 'Si el correo existe, recibirás instrucciones para restablecer tu contraseña.',
  };
}

export async function resetPasswordService(
  input: ResetPasswordBody,
): Promise<MessageResponse> {
  const tokenHash = hashToken(input.token);
  const actionToken = await prisma.authActionToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      type: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  const now = DateTime.utc();
  if (
    !actionToken ||
    actionToken.type !== 'PASSWORD_RESET' ||
    actionToken.usedAt !== null ||
    DateTime.fromJSDate(actionToken.expiresAt, { zone: 'utc' }) <= now
  ) {
    throw new AppError('Token inválido o expirado', 400, 'INVALID_ACTION_TOKEN');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  await prisma.$transaction(async (tx) => {
    await tx.authActionToken.update({
      where: { id: actionToken.id },
      data: { usedAt: now.toJSDate() },
    });
    await tx.user.update({
      where: { id: actionToken.userId },
      data: { passwordHash },
    });
    await tx.refreshToken.updateMany({
      where: { userId: actionToken.userId, revokedAt: null },
      data: { revokedAt: now.toJSDate() },
    });
  });

  logger.info({ userId: actionToken.userId }, 'Contraseña restablecida');
  return { message: 'Contraseña actualizada correctamente' };
}

export async function verifyEmailService(
  input: VerifyEmailBody,
): Promise<MessageResponse> {
  const tokenHash = hashToken(input.token);
  const actionToken = await prisma.authActionToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      type: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  const now = DateTime.utc();
  if (
    !actionToken ||
    actionToken.type !== 'EMAIL_VERIFICATION' ||
    actionToken.usedAt !== null ||
    DateTime.fromJSDate(actionToken.expiresAt, { zone: 'utc' }) <= now
  ) {
    throw new AppError('Token inválido o expirado', 400, 'INVALID_ACTION_TOKEN');
  }

  await prisma.$transaction(async (tx) => {
    await tx.authActionToken.update({
      where: { id: actionToken.id },
      data: { usedAt: now.toJSDate() },
    });
    await tx.user.update({
      where: { id: actionToken.userId },
      data: { emailVerifiedAt: now.toJSDate() },
    });
  });

  logger.info({ userId: actionToken.userId }, 'Correo verificado');
  return { message: 'Correo verificado correctamente' };
}

export async function resendVerificationService(
  input: ResendVerificationBody,
): Promise<MessageResponse> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, name: true, emailVerifiedAt: true },
  });

  if (user && user.emailVerifiedAt === null) {
    const rawToken = generateOpaqueToken();
    await prisma.authActionToken.create({
      data: {
        userId: user.id,
        type: 'EMAIL_VERIFICATION',
        tokenHash: hashToken(rawToken),
        expiresAt: DateTime.utc().plus({ hours: EMAIL_VERIFICATION_HOURS }).toJSDate(),
      },
    });

    try {
      await emailSender.sendVerificationEmail({
        to: user.email,
        name: user.name,
        token: rawToken,
      });
    } catch (emailErr) {
      logger.error({ err: emailErr, userId: user.id }, 'Fallo al reenviar correo de verificación');
    }
  }

  return {
    message: 'Si el correo existe y no está verificado, recibirás un nuevo enlace.',
  };
}

const EMAIL_CHANGE_HOURS = 24;

export async function requestEmailChangeService(
  userId: string,
  input: ChangeEmailBody,
): Promise<MessageResponse> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, passwordHash: true },
  });

  if (!user) {
    throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  const nextEmail = input.email.trim();
  if (nextEmail.toLowerCase() === user.email.toLowerCase()) {
    throw new AppError('El correo nuevo es el actual', 400, 'EMAIL_UNCHANGED');
  }

  const taken = await prisma.user.findFirst({
    where: {
      id: { not: user.id },
      OR: [
        { email: { equals: nextEmail, mode: 'insensitive' } },
        { pendingEmail: { equals: nextEmail, mode: 'insensitive' } },
      ],
    },
    select: { id: true },
  });
  if (taken) {
    throw new AppError('El email ya está registrado', 409, 'EMAIL_TAKEN');
  }

  const rawToken = generateOpaqueToken();
  const now = DateTime.utc();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.authActionToken.updateMany({
        where: { userId: user.id, type: 'EMAIL_CHANGE', usedAt: null },
        data: { usedAt: now.toJSDate() },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { pendingEmail: nextEmail },
      });
      await tx.authActionToken.create({
        data: {
          userId: user.id,
          type: 'EMAIL_CHANGE',
          tokenHash: hashToken(rawToken),
          expiresAt: now.plus({ hours: EMAIL_CHANGE_HOURS }).toJSDate(),
        },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('El email ya está registrado', 409, 'EMAIL_TAKEN');
    }
    throw err;
  }

  try {
    await emailSender.sendEmailChangeEmail({
      to: nextEmail,
      name: user.name,
      token: rawToken,
    });
  } catch (emailErr) {
    logger.error({ err: emailErr, userId: user.id }, 'Fallo al enviar correo de cambio');
  }

  logger.info({ userId: user.id }, 'Cambio de correo solicitado');
  return { message: 'Te enviamos un enlace para confirmar el correo nuevo.' };
}

export async function confirmEmailChangeService(
  input: VerifyEmailBody,
): Promise<MessageResponse> {
  const tokenHash = hashToken(input.token);
  const actionToken = await prisma.authActionToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      type: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { pendingEmail: true } },
    },
  });

  const now = DateTime.utc();
  const pendingEmail = actionToken?.user.pendingEmail ?? null;
  if (
    !actionToken ||
    actionToken.type !== 'EMAIL_CHANGE' ||
    actionToken.usedAt !== null ||
    pendingEmail === null ||
    DateTime.fromJSDate(actionToken.expiresAt, { zone: 'utc' }) <= now
  ) {
    throw new AppError('Token inválido o expirado', 400, 'INVALID_ACTION_TOKEN');
  }

  const taken = await prisma.user.findFirst({
    where: {
      id: { not: actionToken.userId },
      OR: [
        { email: { equals: pendingEmail, mode: 'insensitive' } },
        { pendingEmail: { equals: pendingEmail, mode: 'insensitive' } },
      ],
    },
    select: { id: true },
  });
  if (taken) {
    throw new AppError('El email ya está registrado', 409, 'EMAIL_TAKEN');
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actionToken.userId },
        data: {
          email: pendingEmail,
          pendingEmail: null,
          emailVerifiedAt: now.toJSDate(),
        },
      });
      await tx.authActionToken.update({
        where: { id: actionToken.id },
        data: { usedAt: now.toJSDate() },
      });
      await tx.authActionToken.updateMany({
        where: {
          userId: actionToken.userId,
          type: 'EMAIL_VERIFICATION',
          usedAt: null,
        },
        data: { usedAt: now.toJSDate() },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('El email ya está registrado', 409, 'EMAIL_TAKEN');
    }
    throw err;
  }

  logger.info({ userId: actionToken.userId }, 'Correo de acceso actualizado');
  return { message: 'Correo actualizado correctamente' };
}
