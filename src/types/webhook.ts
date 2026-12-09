import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const webhookParamsSchema = z.object({
  secret: z.string().min(1),
});

export type WebhookParams = z.infer<typeof webhookParamsSchema>;

const messageContentSchema = z
  .object({
    conversation: z.string().optional(),
    extendedTextMessage: z
      .object({
        text: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

export const evolutionWebhookBodySchema = z
  .object({
    event: z.string(),
    instance: z.string().min(1),
    data: z
      .object({
        key: z
          .object({
            remoteJid: z.string().optional(),
            fromMe: z.boolean().optional(),
            id: z.string().optional(),
          })
          .passthrough(),
        pushName: z.string().optional(),
        message: messageContentSchema.optional(),
        messageType: z.string().optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type EvolutionWebhookBody = z.infer<typeof evolutionWebhookBodySchema>;

export type NormalizedInboundMessage = {
  /** Evolution: nombre de instancia. Meta: phone_number_id. */
  instanceName: string;
  phone: string;
  text: string;
  whatsappMessageId: string;
  fromMe: boolean;
  contactName: string | undefined;
};

const TEXT_EVENTS = new Set(['messages.upsert', 'MESSAGES_UPSERT']);

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function extractText(message: EvolutionWebhookBody['data']['message']): string | null {
  if (!message) {
    return null;
  }
  if (typeof message.conversation === 'string' && message.conversation.length > 0) {
    return message.conversation;
  }
  const extended = message.extendedTextMessage?.text;
  if (typeof extended === 'string' && extended.length > 0) {
    return extended;
  }
  return null;
}

export function normalizeEvolutionMessage(
  body: EvolutionWebhookBody,
): NormalizedInboundMessage | null {
  if (!TEXT_EVENTS.has(body.event)) {
    return null;
  }

  const remoteJid = body.data.key.remoteJid;
  const whatsappMessageId = body.data.key.id;
  if (!remoteJid || !whatsappMessageId) {
    return null;
  }

  if (remoteJid.endsWith('@g.us')) {
    return null;
  }

  const text = extractText(body.data.message);
  if (!text) {
    return null;
  }

  const phone = digitsOnly(remoteJid.split('@')[0] ?? '');
  if (!phone) {
    return null;
  }

  return {
    instanceName: body.instance,
    phone,
    text,
    whatsappMessageId,
    fromMe: body.data.key.fromMe === true,
    contactName: body.data.pushName,
  };
}

const metaTextMessageSchema = z
  .object({
    from: z.string().optional(),
    id: z.string().optional(),
    type: z.string().optional(),
    text: z
      .object({
        body: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const metaContactSchema = z
  .object({
    wa_id: z.string().optional(),
    profile: z
      .object({
        name: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const metaWebhookBodySchema = z
  .object({
    object: z.string().optional(),
    entry: z
      .array(
        z
          .object({
            changes: z
              .array(
                z
                  .object({
                    field: z.string().optional(),
                    value: z
                      .object({
                        metadata: z
                          .object({
                            phone_number_id: z.string().optional(),
                          })
                          .passthrough()
                          .optional(),
                        contacts: z.array(metaContactSchema).optional(),
                        messages: z.array(metaTextMessageSchema).optional(),
                      })
                      .passthrough()
                      .optional(),
                  })
                  .passthrough(),
              )
              .optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

export type MetaWebhookBody = z.infer<typeof metaWebhookBodySchema>;

export function metaSignatureMatches(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (signatureHeader === undefined || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const received = signatureHeader.slice('sha256='.length);
  const expected = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

export function normalizeMetaMessages(body: MetaWebhookBody): NormalizedInboundMessage[] {
  if (body.object !== undefined && body.object !== 'whatsapp_business_account') {
    return [];
  }

  const inbound: NormalizedInboundMessage[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== undefined && change.field !== 'messages') {
        continue;
      }

      const phoneNumberId = change.value?.metadata?.phone_number_id;
      if (phoneNumberId === undefined || phoneNumberId.length === 0) {
        continue;
      }

      for (const message of change.value?.messages ?? []) {
        if (message.type !== 'text') {
          continue;
        }

        const text = message.text?.body;
        const whatsappMessageId = message.id;
        const phone = digitsOnly(message.from ?? '');
        if (
          text === undefined ||
          text.length === 0 ||
          whatsappMessageId === undefined ||
          whatsappMessageId.length === 0 ||
          phone.length === 0
        ) {
          continue;
        }

        const contact = change.value?.contacts?.find(
          (item) => item.wa_id !== undefined && digitsOnly(item.wa_id) === phone,
        );
        const contactName = contact?.profile?.name;

        inbound.push({
          instanceName: phoneNumberId,
          phone,
          text,
          whatsappMessageId,
          fromMe: false,
          contactName:
            contactName !== undefined && contactName.length > 0 ? contactName : undefined,
        });
      }
    }
  }

  return inbound;
}

export type WebhookProcessResult = {
  status: 'ignored' | 'duplicate' | 'processed';
};
