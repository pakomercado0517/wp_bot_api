import type { Request, RequestHandler, Response } from 'express';
import { DateTime } from 'luxon';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { asyncHandler } from '../../utils/async-handler.js';

function healthBody(status: 'ok' | 'error'): { status: 'ok' | 'error'; timestamp: string | null } {
  return {
    status,
    timestamp: DateTime.utc().toISO(),
  };
}

export const getHealth: RequestHandler = asyncHandler(async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json(healthBody('ok'));
  } catch (err) {
    logger.error({ err }, 'Health check sin respuesta de la base');
    res.status(503).json(healthBody('error'));
  }
});
