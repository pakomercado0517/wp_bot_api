import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import {
  connectEvolutionInstance,
  createEvolutionInstance,
  evolutionInstanceExists,
  evolutionWebhookUrl,
  getEvolutionConnectionState,
  setEvolutionWebhook,
} from '../../lib/whatsapp/evolution-instance.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  WhatsappConnectionBody,
  WhatsappConnectionResponse,
} from '../../types/whatsapp.js';

export async function connectWhatsappService(
  input: WhatsappConnectionBody,
): Promise<WhatsappConnectionResponse> {
  const business = await prisma.business.findUnique({
    where: { id: input.businessId },
    select: { id: true, evolutionInstanceName: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  const webhookUrl = evolutionWebhookUrl(env.API_PUBLIC_URL, env.WEBHOOK_SECRET);
  const instanceName = business.evolutionInstanceName;
  const exists = await evolutionInstanceExists(instanceName);

  let createdQr: string | null = null;
  if (!exists) {
    createdQr = await createEvolutionInstance(instanceName, webhookUrl);
  } else {
    await setEvolutionWebhook(instanceName, webhookUrl);
  }

  const state = await getEvolutionConnectionState(instanceName);
  if (state === 'open') {
    logger.info({ businessId: business.id, instanceName, state }, 'WhatsApp ya está conectado');
    return {
      evolutionInstanceName: instanceName,
      state: 'open',
      qr: null,
    };
  }

  const qr = createdQr ?? (await connectEvolutionInstance(instanceName));
  logger.info({ businessId: business.id, instanceName, state }, 'QR de WhatsApp consultado');

  return {
    evolutionInstanceName: instanceName,
    state,
    qr,
  };
}
