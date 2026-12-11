import { DateTime } from 'luxon';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { isHandoffTimedOut } from '../modules/conversations/handoff-timeout.js';

export const HANDOFF_POLL_MS = 5 * 60 * 1000;

export async function runHandoffTimeouts(now = DateTime.utc()): Promise<void> {
  const rows = await prisma.conversation.findMany({
    where: {
      handoffStatus: 'HUMAN_HANDLING',
      lastMessageAt: { not: null },
    },
    select: {
      id: true,
      businessId: true,
      lastMessageAt: true,
      business: { select: { handoffTimeoutMinutes: true } },
    },
  });

  const dueIds = rows.flatMap((row) => {
    if (
      isHandoffTimedOut(
        row.lastMessageAt,
        row.business.handoffTimeoutMinutes,
        now,
      )
    ) {
      return [row.id];
    }
    return [];
  });

  if (dueIds.length === 0) {
    return;
  }

  const updated = await prisma.conversation.updateMany({
    where: {
      id: { in: dueIds },
      handoffStatus: 'HUMAN_HANDLING',
    },
    data: { handoffStatus: 'BOT_HANDLING' },
  });

  logger.info({ count: updated.count }, 'Chats devueltos al bot por plazo');
}

export function startHandoffTimeouts(): () => void {
  const tick = (): void => {
    void runHandoffTimeouts().catch((err: unknown) => {
      logger.error({ err }, 'Fallo el barrido de pausas vencidas');
    });
  };

  tick();
  const timer = setInterval(tick, HANDOFF_POLL_MS);
  return () => {
    clearInterval(timer);
  };
}
