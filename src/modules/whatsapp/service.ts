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
import type { WhatsappConnectionResponse } from '../../types/whatsapp.js';

async function findBusinessInstance(businessId: string): Promise<{
  id: string;
  evolutionInstanceName: string;
}> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, evolutionInstanceName: true },
  });

  if (!business) {
    throw new AppError('Negocio no encontrado', 404, 'BUSINESS_NOT_FOUND');
  }

  return business;
}

export async function getWhatsappStatusService(
  businessId: string,
): Promise<WhatsappConnectionResponse> {
  const business = await findBusinessInstance(businessId);
  const instanceName = business.evolutionInstanceName;
  const exists = await evolutionInstanceExists(instanceName);

  if (!exists) {
    logger.info(
      { businessId: business.id, instanceName, state: 'close' },
      'WhatsApp sin instancia',
    );
    return {
      evolutionInstanceName: instanceName,
      state: 'close',
      qr: null,
    };
  }

  const state = await getEvolutionConnectionState(instanceName);
  logger.info(
    { businessId: business.id, instanceName, state },
    'Estado de WhatsApp consultado',
  );

  return {
    evolutionInstanceName: instanceName,
    state,
    qr: null,
  };
}

export async function connectWhatsappService(
  businessId: string,
): Promise<WhatsappConnectionResponse> {
  const business = await findBusinessInstance(businessId);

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
