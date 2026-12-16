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

const evolutionMessageWebhookSchema = z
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

const evolutionConnectionWebhookSchema = z
  .object({
    event: z.string(),
    instance: z.string().min(1),
    data: z
      .object({
        state: z.string().optional(),
        status: z.string().optional(),
        instance: z
          .object({
            state: z.string().optional(),
            status: z.string().optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const evolutionWebhookBodySchema = z.union([
  evolutionMessageWebhookSchema,
  evolutionConnectionWebhookSchema,
]);

export type EvolutionWebhookBody = z.infer<typeof evolutionWebhookBodySchema>;

export type NormalizedInboundMessage = {
  /** Evolution: nombre de instancia. Meta: phone_number_id. */
  instanceName: string;
  phone: string;
  /**
   * JID al que hay que contestar cuando el chat usa `@lid`.
   * Vacío si el webhook solo trae el número.
   */
  replyJid: string | undefined;
  text: string;
  whatsappMessageId: string;
  fromMe: boolean;
  contactName: string | undefined;
};

const TEXT_EVENTS = new Set(['messages.upsert', 'MESSAGES_UPSERT']);
const CONNECTION_EVENTS = new Set(['connection.update', 'CONNECTION_UPDATE']);

export type WhatsappConnectionStateNotice = 'open' | 'connecting' | 'close';

export type NormalizedConnectionUpdate = {
  instanceName: string;
  state: WhatsappConnectionStateNotice;
};

function readConnectionNotice(data: unknown): WhatsappConnectionStateNotice | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }

  const record = data as {
    state?: unknown;
    status?: unknown;
    instance?: { state?: unknown; status?: unknown };
  };
  const raw =
    (typeof record.state === 'string' ? record.state : undefined) ??
    (typeof record.status === 'string' ? record.status : undefined) ??
    (typeof record.instance?.state === 'string' ? record.instance.state : undefined) ??
    (typeof record.instance?.status === 'string' ? record.instance.status : undefined);

  if (raw === 'open' || raw === 'connecting' || raw === 'close') {
    return raw;
  }
  return null;
}

export function normalizeEvolutionConnection(
  body: EvolutionWebhookBody,
): NormalizedConnectionUpdate | null {
  if (!CONNECTION_EVENTS.has(body.event)) {
    return null;
  }

  const state = readConnectionNotice(body.data);
  if (state === null) {
    return null;
  }

  return { instanceName: body.instance, state };
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function bareChatJid(jid: string): string | undefined {
  const at = jid.lastIndexOf('@');
  if (at <= 0) {
    return undefined;
  }
  const server = jid.slice(at + 1);
  const user = jid.slice(0, at).split(':')[0] ?? '';
  if (user.length === 0 || server.length === 0) {
    return undefined;
  }
  return `${user}@${server}`;
}

function chatAddress(remoteJid: string, remoteJidAlt: string | undefined): {
  phone: string;
  replyJid: string | undefined;
} | null {
  const bare = [remoteJid, remoteJidAlt]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => bareChatJid(value))
    .filter((value): value is string => value !== undefined);

  const lid = bare.find((jid) => jid.endsWith('@lid'));
  const phoneJid = bare.find((jid) => jid.endsWith('@s.whatsapp.net'));
  const phoneSource = phoneJid ?? lid;
  if (phoneSource === undefined) {
    return null;
  }
  const phone = digitsOnly(phoneSource.split('@')[0] ?? '');
  if (phone.length === 0) {
    return null;
  }
  return { phone, replyJid: lid };
}

export function replyJidFromJids(
  remoteJid: string | undefined,
  remoteJidAlt: string | undefined,
): string | undefined {
  const primary = remoteJid ?? remoteJidAlt;
  if (primary === undefined || primary.length === 0) {
    return undefined;
  }
  return chatAddress(primary, remoteJid === undefined ? undefined : remoteJidAlt)?.replyJid;
}

function extractText(message: {
  conversation?: string;
  extendedTextMessage?: { text?: string };
} | undefined): string | null {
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
  const data = 'data' in body ? body.data : undefined;
  if (!TEXT_EVENTS.has(body.event) || data == null || !('key' in data)) {
    return null;
  }

  const key = data.key;
  if (typeof key !== 'object' || key === null) {
    return null;
  }

  const messageKey = key as {
    remoteJid?: string;
    remoteJidAlt?: string;
    fromMe?: boolean;
    id?: string;
  };
  const remoteJid = messageKey.remoteJid;
  const whatsappMessageId = messageKey.id;
  if (!remoteJid || !whatsappMessageId) {
    return null;
  }

  if (remoteJid.endsWith('@g.us') || messageKey.remoteJidAlt?.endsWith('@g.us') === true) {
    return null;
  }

  const address = chatAddress(remoteJid, messageKey.remoteJidAlt);
  if (address === null) {
    return null;
  }

  const message =
    'message' in data && typeof data.message === 'object'
      ? (data.message as {
          conversation?: string;
          extendedTextMessage?: { text?: string };
        })
      : undefined;
  const text = extractText(message);
  if (!text) {
    return null;
  }

  const contactName =
    'pushName' in data && typeof data.pushName === 'string' ? data.pushName : undefined;

  return {
    instanceName: body.instance,
    phone: address.phone,
    replyJid: address.replyJid,
    text,
    whatsappMessageId,
    fromMe: messageKey.fromMe === true,
    contactName,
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
          replyJid: undefined,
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
