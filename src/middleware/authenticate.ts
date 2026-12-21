import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import type { AuthUser } from '../types/auth.js';
import { asyncHandler } from '../utils/async-handler.js';
import { AppError } from './error-handler.js';

type AccessTokenPayload = {
  sub: string;
};

function isAccessTokenPayload(value: unknown): value is AccessTokenPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  if (!('sub' in value)) {
    return false;
  }
  return typeof (value as { sub: unknown }).sub === 'string';
}

function extractBearerToken(header: string | undefined): string {
  if (!header) {
    throw new AppError('Token de acceso requerido', 401, 'UNAUTHORIZED');
  }

  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError('Token de acceso inválido', 401, 'UNAUTHORIZED');
  }

  return token;
}

export const authenticate: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req.headers.authorization);

    let payload: unknown;
    try {
      payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });

    } catch {
      throw new AppError('Token de acceso inválido', 401, 'UNAUTHORIZED');
    }

    if (!isAccessTokenPayload(payload)) {
      throw new AppError('Token de acceso inválido', 401, 'UNAUTHORIZED');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        businessId: true,
        email: true,
        name: true,
        role: true,
        emailVerifiedAt: true,
        pendingEmail: true,
      },
    });

    if (!user) {
      throw new AppError('Usuario no encontrado', 401, 'UNAUTHORIZED');
    }

    req.user = {
      id: user.id,
      businessId: user.businessId,
      email: user.email,
      name: user.name,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
      pendingEmail: user.pendingEmail,
    } satisfies AuthUser;
    next();
  },
);
