import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import { logger } from '../logger.js';
import type {
  SendTextInput,
  SendTextResult,
  WhatsappMessenger,
} from '../../types/whatsapp.js';

const GRAPH_HOST = 'https://graph.facebook.com';

function extractWhatsappMessageId(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null || !('messages' in payload)) {
    throw new AppError(
      'Respuesta inválida de WhatsApp',
      502,
      'WHATSAPP_SEND_FAILED',
    );
  }

  const messages = payload.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new AppError(
      'Respuesta de WhatsApp sin id de mensaje',
      502,
      'WHATSAPP_SEND_FAILED',
    );
  }

  const first: unknown = messages[0];
  if (typeof first !== 'object' || first === null || !('id' in first)) {
    throw new AppError(
      'Respuesta de WhatsApp sin id de mensaje',
      502,
      'WHATSAPP_SEND_FAILED',
    );
  }

  if (typeof first.id !== 'string' || first.id.length === 0) {
    throw new AppError(
      'Respuesta de WhatsApp sin id de mensaje',
      502,
      'WHATSAPP_SEND_FAILED',
    );
  }

  return first.id;
}

export const metaMessenger: WhatsappMessenger = {
  async sendText(input: SendTextInput): Promise<SendTextResult> {
    const phoneNumberId = input.phoneNumberId;
    const version = env.WHATSAPP_GRAPH_API_VERSION;
    const token = env.WHATSAPP_ACCESS_TOKEN;
    if (
      phoneNumberId === null ||
      phoneNumberId.length === 0 ||
      version === undefined ||
      token === undefined
    ) {
      throw new AppError(
        'WhatsApp no está configurado para este negocio',
        502,
        'WHATSAPP_SEND_FAILED',
      );
    }

    const url = `${GRAPH_HOST}/${version}/${encodeURIComponent(phoneNumberId)}/messages`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: input.phone,
          type: 'text',
          text: {
            preview_url: false,
            body: input.text,
          },
        }),
      });
    } catch (err) {
      logger.error({ err, phoneNumberId }, 'Fallo de red al enviar por WhatsApp');
      throw new AppError(
        'No se pudo contactar WhatsApp',
        502,
        'WHATSAPP_SEND_FAILED',
      );
    }

    if (!response.ok) {
      logger.error(
        { status: response.status, phoneNumberId },
        'WhatsApp rechazó el envío',
      );
      throw new AppError(
        'WhatsApp rechazó el envío',
        502,
        'WHATSAPP_SEND_FAILED',
      );
    }

    const payload: unknown = await response.json();
    const whatsappMessageId = extractWhatsappMessageId(payload);

    logger.info(
      { phoneNumberId, messageId: whatsappMessageId },
      'Mensaje enviado por WhatsApp',
    );

    return { whatsappMessageId };
  },
};
