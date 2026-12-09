import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import { logger } from '../logger.js';
import type {
  EvolutionMessenger,
  SendTextInput,
  SendTextResult,
  ShowTypingInput,
} from '../../types/whatsapp.js';

function extractWhatsappMessageId(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null) {
    throw new AppError(
      'Respuesta inválida de Evolution',
      502,
      'EVOLUTION_SEND_FAILED',
    );
  }

  const key = 'key' in payload ? payload.key : undefined;
  if (typeof key !== 'object' || key === null || !('id' in key)) {
    throw new AppError(
      'Respuesta de Evolution sin id de mensaje',
      502,
      'EVOLUTION_SEND_FAILED',
    );
  }

  if (typeof key.id !== 'string' || key.id.length === 0) {
    throw new AppError(
      'Respuesta de Evolution sin id de mensaje',
      502,
      'EVOLUTION_SEND_FAILED',
    );
  }

  return key.id;
}

export const evolutionMessenger: EvolutionMessenger = {
  async showTyping(input: ShowTypingInput): Promise<void> {
    const url = `${env.EVOLUTION_API_URL}/chat/sendPresence/${encodeURIComponent(input.instanceName)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.EVOLUTION_API_KEY,
        },
        body: JSON.stringify({
          number: input.phone,
          presence: 'composing',
          delay: input.delayMs,
        }),
      });
    } catch (err) {
      logger.error(
        { err, instanceName: input.instanceName },
        'Fallo de red al mostrar escribiendo',
      );
      throw new AppError(
        'No se pudo contactar Evolution',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    if (!response.ok) {
      logger.error(
        { status: response.status, instanceName: input.instanceName },
        'Evolution rechazó sendPresence',
      );
      throw new AppError(
        'Evolution rechazó el envío',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    await response.arrayBuffer();
    logger.info(
      { instanceName: input.instanceName, delayMs: input.delayMs },
      'Indicador de escritura enviado',
    );
  },

  async sendText(input: SendTextInput): Promise<SendTextResult> {
    const url = `${env.EVOLUTION_API_URL}/message/sendText/${encodeURIComponent(input.instanceName)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.EVOLUTION_API_KEY,
        },
        body: JSON.stringify({
          number: input.phone,
          text: input.text,
        }),
      });
    } catch (err) {
      logger.error({ err, instanceName: input.instanceName }, 'Fallo de red al enviar por Evolution');
      throw new AppError(
        'No se pudo contactar Evolution',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    if (!response.ok) {
      logger.error(
        { status: response.status, instanceName: input.instanceName },
        'Evolution rechazó sendText',
      );
      throw new AppError(
        'Evolution rechazó el envío',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    const payload: unknown = await response.json();
    const whatsappMessageId = extractWhatsappMessageId(payload);

    logger.info(
      { instanceName: input.instanceName, messageId: whatsappMessageId },
      'Mensaje enviado por Evolution',
    );

    return { whatsappMessageId };
  },
};
