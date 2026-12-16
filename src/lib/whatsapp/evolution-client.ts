import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import { logger } from '../logger.js';
import { replyJidFromJids } from '../../types/webhook.js';
import type {
  FindReplyJidInput,
  SendTextInput,
  SendTextResult,
  WhatsappMessenger,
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

function lidFromFindMessages(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null || !('messages' in payload)) {
    return undefined;
  }
  const messages = payload.messages;
  if (typeof messages !== 'object' || messages === null || !('records' in messages)) {
    return undefined;
  }
  const records = messages.records;
  if (!Array.isArray(records)) {
    return undefined;
  }

  for (const record of records) {
    if (typeof record !== 'object' || record === null || !('key' in record)) {
      continue;
    }
    const key = record.key;
    if (typeof key !== 'object' || key === null) {
      continue;
    }
    const remoteJid =
      'remoteJid' in key && typeof key.remoteJid === 'string' ? key.remoteJid : undefined;
    const remoteJidAlt =
      'remoteJidAlt' in key && typeof key.remoteJidAlt === 'string' ? key.remoteJidAlt : undefined;
    const replyJid = replyJidFromJids(remoteJid, remoteJidAlt);
    if (replyJid !== undefined) {
      return replyJid;
    }
  }

  return undefined;
}

export const evolutionMessenger: WhatsappMessenger & {
  findReplyJid(input: FindReplyJidInput): Promise<string | undefined>;
} = {
  async findReplyJid(input: FindReplyJidInput): Promise<string | undefined> {
    const url = `${env.EVOLUTION_API_URL}/chat/findMessages/${encodeURIComponent(input.instanceName)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.EVOLUTION_API_KEY,
        },
        body: JSON.stringify({
          where: { key: { id: input.messageId } },
          page: 1,
          offset: 5,
        }),
      });
    } catch (err) {
      logger.error(
        { err, instanceName: input.instanceName, messageId: input.messageId },
        'Fallo de red al buscar el mensaje en Evolution',
      );
      throw new AppError(
        'No se pudo contactar Evolution',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    if (!response.ok) {
      logger.error(
        { status: response.status, instanceName: input.instanceName, messageId: input.messageId },
        'Evolution rechazó findMessages',
      );
      throw new AppError(
        'Evolution rechazó la consulta',
        502,
        'EVOLUTION_SEND_FAILED',
      );
    }

    const payload: unknown = await response.json();
    return lidFromFindMessages(payload);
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
          ...(input.delayMs !== undefined ? { delay: input.delayMs } : {}),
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
      {
        instanceName: input.instanceName,
        messageId: whatsappMessageId,
        ...(input.delayMs !== undefined ? { delayMs: input.delayMs } : {}),
      },
      'Mensaje enviado por Evolution',
    );

    return { whatsappMessageId };
  },
};
