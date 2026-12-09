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
  phone: string;
  text: string;
};

export type SendTextResult = {
  whatsappMessageId: string;
};

export type ShowTypingInput = {
  instanceName: string;
  phone: string;
  delayMs: number;
};

export type WhatsappMessenger = {
  sendText(input: SendTextInput): Promise<SendTextResult>;
};

export type EvolutionMessenger = WhatsappMessenger & {
  showTyping(input: ShowTypingInput): Promise<void>;
};
