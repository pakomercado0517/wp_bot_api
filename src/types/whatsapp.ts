import { z } from 'zod';

export const whatsappConnectionSchema = z.object({
  businessId: z.string().min(1, 'El negocio es obligatorio'),
});

export type WhatsappConnectionBody = z.infer<typeof whatsappConnectionSchema>;

export type WhatsappConnectionState = 'open' | 'connecting' | 'close';

export type WhatsappConnectionResponse = {
  evolutionInstanceName: string;
  state: WhatsappConnectionState;
  qr: string | null;
};

export type SendTextInput = {
  instanceName: string;
  phoneNumberId: string | null;
  /** Teléfono en dígitos, o un JID (`…@lid`) cuando el chat ya no usa el número. */
  phone: string;
  text: string;
  /** Evolution espera este tiempo en `composing` y después envía el texto. */
  delayMs?: number;
};

export type SendTextResult = {
  whatsappMessageId: string;
};

export type FindReplyJidInput = {
  instanceName: string;
  messageId: string;
};

export type WhatsappMessenger = {
  sendText(input: SendTextInput): Promise<SendTextResult>;
};
