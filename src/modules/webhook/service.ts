import { createHash, timingSafeEqual } from 'node:crypto';
import { DateTime } from 'luxon';
import { z } from 'zod';
import {
  HINT_BACK_HOME,
  HINT_BACK_STEP,
  HINT_PICK_NUMBER,
  HINT_PICK_NUMBER_BACK,
  bold,
  lines,
  optionLabel,
} from '../../bot/format.js';
import { routeMessage } from '../../bot/router.js';
import {
  listAvailableDaysForStaff,
  listAvailableSlotsForStaff,
  type StaffBoundAppointment,
} from '../../bot/slots.js';
import { env } from '../../config/env.js';
import { isServiceActive } from '../billing/access.js';
import { isInstantOnClosure, listClosuresInWindow } from '../closures/service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { evolutionMessenger } from '../../lib/whatsapp/evolution-client.js';
import { emailSender } from '../../lib/email/email-sender.js';
import { metaMessenger } from '../../lib/whatsapp/meta-client.js';
import { AppError } from '../../middleware/error-handler.js';
import { isHandoffTimedOut } from '../conversations/handoff-timeout.js';
import {
  cancelCustomerAppointment,
  confirmCustomerAppointment,
  rescheduleCustomerAppointment,
} from '../appointments/service.js';
import type {
  AppointmentIntent,
  BookingOptions,
  BotProductInfo,
  BotStaffInfo,
  CustomerAppointmentOption,
  FlowContext,
  FlowStep,
  HandoffStatus,
} from '../../types/bot.js';
import type {
  EvolutionWebhookBody,
  MetaWebhookBody,
  NormalizedConnectionUpdate,
  NormalizedInboundMessage,
  WebhookProcessResult,
} from '../../types/webhook.js';
import {
  metaSignatureMatches,
  normalizeEvolutionConnection,
  normalizeEvolutionMessage,
  normalizeMetaMessages,
} from '../../types/webhook.js';

const flowContextSchema = z.object({
  productServiceId: z.string().optional(),
  productName: z.string().optional(),
  durationMinutes: z.number().int().positive().optional(),
  staffId: z.string().optional(),
  staffName: z.string().optional(),
  assignAnyStaff: z.boolean().optional(),
  selectedDate: z.string().optional(),
  selectedSlotStartsAt: z.string().optional(),
  offeredDays: z.array(z.string()).optional(),
  offeredSlots: z.array(z.string()).optional(),
  appointmentId: z.string().optional(),
  offeredAppointmentIds: z.array(z.string()).optional(),
});

function parseFlowContext(value: unknown): FlowContext {
  const parsed = flowContextSchema.safeParse(value);
  if (!parsed.success) {
    return {};
  }

  const next: FlowContext = {};
  const data = parsed.data;
  if (data.productServiceId !== undefined) {
    next.productServiceId = data.productServiceId;
  }
  if (data.productName !== undefined) {
    next.productName = data.productName;
  }
  if (data.durationMinutes !== undefined) {
    next.durationMinutes = data.durationMinutes;
  }
  if (data.staffId !== undefined) {
    next.staffId = data.staffId;
  }
  if (data.staffName !== undefined) {
    next.staffName = data.staffName;
  }
  if (data.assignAnyStaff === true) {
    next.assignAnyStaff = true;
  }
  if (data.selectedDate !== undefined) {
    next.selectedDate = data.selectedDate;
  }
  if (data.selectedSlotStartsAt !== undefined) {
    next.selectedSlotStartsAt = data.selectedSlotStartsAt;
  }
  if (data.offeredDays !== undefined) {
    next.offeredDays = data.offeredDays;
  }
  if (data.offeredSlots !== undefined) {
    next.offeredSlots = data.offeredSlots;
  }
  if (data.appointmentId !== undefined) {
    next.appointmentId = data.appointmentId;
  }
  if (data.offeredAppointmentIds !== undefined) {
    next.offeredAppointmentIds = data.offeredAppointmentIds;
  }
  return next;
}

function toFlowContext(partial: {
  productServiceId?: string | undefined;
  productName?: string | undefined;
  durationMinutes?: number | undefined;
  staffId?: string | undefined;
  staffName?: string | undefined;
  assignAnyStaff?: boolean | undefined;
  selectedDate?: string | undefined;
  selectedSlotStartsAt?: string | undefined;
  offeredDays?: string[] | undefined;
  offeredSlots?: string[] | undefined;
  appointmentId?: string | undefined;
  offeredAppointmentIds?: string[] | undefined;
}): FlowContext {
  const next: FlowContext = {};
  if (partial.productServiceId !== undefined) {
    next.productServiceId = partial.productServiceId;
  }
  if (partial.productName !== undefined) {
    next.productName = partial.productName;
  }
  if (partial.durationMinutes !== undefined) {
    next.durationMinutes = partial.durationMinutes;
  }
  if (partial.staffId !== undefined) {
    next.staffId = partial.staffId;
  }
  if (partial.staffName !== undefined) {
    next.staffName = partial.staffName;
  }
  if (partial.assignAnyStaff === true) {
    next.assignAnyStaff = true;
  }
  if (partial.selectedDate !== undefined) {
    next.selectedDate = partial.selectedDate;
  }
  if (partial.selectedSlotStartsAt !== undefined) {
    next.selectedSlotStartsAt = partial.selectedSlotStartsAt;
  }
  if (partial.offeredDays !== undefined) {
    next.offeredDays = partial.offeredDays;
  }
  if (partial.offeredSlots !== undefined) {
    next.offeredSlots = partial.offeredSlots;
  }
  if (partial.appointmentId !== undefined) {
    next.appointmentId = partial.appointmentId;
  }
  if (partial.offeredAppointmentIds !== undefined) {
    next.offeredAppointmentIds = partial.offeredAppointmentIds;
  }
  return next;
}

function normalizeChoice(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function parseChoiceIndex(text: string, max: number): number | null {
  const normalized = normalizeChoice(text);
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  if (value < 1 || value > max) {
    return null;
  }
  return value - 1;
}

function needsBookingData(step: FlowStep): boolean {
  return (
    step === 'BOOK_SERVICE' ||
    step === 'BOOK_STAFF' ||
    step === 'BOOK_DATE' ||
    step === 'BOOK_SLOT' ||
    step === 'BOOK_CONFIRM' ||
    step === 'APPOINTMENT_ACTION' ||
    step === 'APPOINTMENT_REMINDER' ||
    step === 'RESCHEDULE_DATE' ||
    step === 'RESCHEDULE_SLOT' ||
    step === 'RESCHEDULE_CONFIRM' ||
    step === 'CATALOG_DETAIL'
  );
}

function needsUpcomingAppointments(step: FlowStep): boolean {
  return (
    step === 'MENU' ||
    step === 'MY_APPOINTMENTS' ||
    step === 'APPOINTMENT_ACTION' ||
    step === 'APPOINTMENT_REMINDER' ||
    step === 'CANCEL_CONFIRM' ||
    step === 'RESCHEDULE_DATE' ||
    step === 'RESCHEDULE_SLOT' ||
    step === 'RESCHEDULE_CONFIRM'
  );
}

function isRescheduleStep(step: FlowStep): boolean {
  return (
    step === 'RESCHEDULE_DATE' ||
    step === 'RESCHEDULE_SLOT' ||
    step === 'RESCHEDULE_CONFIRM'
  );
}

class SlotTakenError extends Error {
  constructor() {
    super('SLOT_TAKEN');
    this.name = 'SlotTakenError';
  }
}

function rangesOverlap(
  start: Date,
  end: Date,
  appointments: Array<{ startsAt: Date; endsAt: Date }>,
): boolean {
  const startMs = start.getTime();
  const endMs = end.getTime();
  return appointments.some((appointment) => {
    return startMs < appointment.endsAt.getTime() && endMs > appointment.startsAt.getTime();
  });
}

function staffIdsForBooking(input: {
  step: FlowStep;
  context: FlowContext;
  text: string;
  staff: BotStaffInfo[];
}): string[] {
  if (input.staff.length === 0) {
    return [];
  }

  if (input.step === 'BOOK_SERVICE') {
    return input.staff.length === 1 ? [input.staff[0]!.id] : [];
  }

  if (input.step === 'CATALOG_DETAIL') {
    const normalized = normalizeChoice(input.text).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    if (normalized !== '1') {
      return [];
    }
    return input.staff.length === 1 ? [input.staff[0]!.id] : [];
  }

  if (input.step === 'BOOK_STAFF') {
    const index = parseChoiceIndex(input.text, input.staff.length + 1);
    if (index === null) {
      return [];
    }
    if (index === input.staff.length) {
      return input.staff.map((person) => person.id);
    }
    const person = input.staff[index];
    return person ? [person.id] : [];
  }

  if (input.context.assignAnyStaff === true) {
    return input.staff.map((person) => person.id);
  }

  if (input.context.staffId !== undefined) {
    return [input.context.staffId];
  }

  if (input.staff.length === 1) {
    return [input.staff[0]!.id];
  }

  return [];
}

function buildBookingOptions(input: {
  step: FlowStep;
  context: FlowContext;
  text: string;
  timezone: string;
  hours: Array<{
    weekday: number;
    opensAt: string;
    closesAt: string;
    breakStartsAt?: string | null;
    breakEndsAt?: string | null;
  }>;
  products: BotProductInfo[];
  staff: BotStaffInfo[];
  appointments: StaffBoundAppointment[];
  closedDates: string[];
  cleanupMinutes: number;
  now: DateTime;
}): BookingOptions | undefined {
  if (!needsBookingData(input.step)) {
    return undefined;
  }

  const step: FlowStep =
    input.step === 'RESCHEDULE_DATE'
      ? 'BOOK_DATE'
      : input.step === 'RESCHEDULE_SLOT' || input.step === 'RESCHEDULE_CONFIRM'
        ? 'BOOK_SLOT'
        : input.step;

  const staffIds = staffIdsForBooking({
    step,
    context: input.context,
    text: input.text,
    staff: input.staff,
  });

  const base = {
    timezone: input.timezone,
    hours: input.hours,
    staffIds,
    appointments: input.appointments,
    closedDates: input.closedDates,
    cleanupMinutes: input.cleanupMinutes,
    from: input.now,
    dayCount: 7,
    now: input.now,
  };

  if (step === 'CATALOG_DETAIL') {
    const durationMinutes = input.context.durationMinutes;
    if (durationMinutes === undefined || staffIds.length === 0) {
      return { availableDays: [], availableSlots: [] };
    }
    const availableDays = listAvailableDaysForStaff({
      ...base,
      durationMinutes,
    });
    return { availableDays, availableSlots: [] };
  }

  if (step === 'BOOK_SERVICE' || step === 'BOOK_STAFF') {
    let durationMinutes = input.context.durationMinutes;
    if (step === 'BOOK_SERVICE') {
      const index = parseChoiceIndex(input.text, input.products.length);
      if (index === null) {
        return { availableDays: [], availableSlots: [] };
      }
      durationMinutes = input.products[index]?.durationMinutes;
    }

    if (durationMinutes === undefined || staffIds.length === 0) {
      return { availableDays: [], availableSlots: [] };
    }

    const availableDays = listAvailableDaysForStaff({
      ...base,
      durationMinutes,
    });
    return { availableDays, availableSlots: [] };
  }

  const durationMinutes = input.context.durationMinutes;
  if (durationMinutes === undefined || staffIds.length === 0) {
    return { availableDays: [], availableSlots: [] };
  }

  const availableDays = listAvailableDaysForStaff({
    ...base,
    durationMinutes,
  });

  if (step === 'APPOINTMENT_ACTION' || step === 'APPOINTMENT_REMINDER') {
    return { availableDays, availableSlots: [] };
  }

  if (step === 'BOOK_DATE') {
    const index = parseChoiceIndex(input.text, availableDays.length);
    if (index === null) {
      return { availableDays, availableSlots: [] };
    }
    const date = availableDays[index]!;
    const availableSlots = listAvailableSlotsForStaff({
      timezone: input.timezone,
      date,
      hours: input.hours,
      durationMinutes,
      cleanupMinutes: input.cleanupMinutes,
      staffIds,
      appointments: input.appointments,
      closedDates: input.closedDates,
      now: input.now,
    });
    return { availableDays, availableSlots };
  }

  const selectedDate = input.context.selectedDate;
  if (selectedDate === undefined) {
    return { availableDays, availableSlots: [] };
  }

  const availableSlots = listAvailableSlotsForStaff({
    timezone: input.timezone,
    date: selectedDate,
    hours: input.hours,
    durationMinutes,
    cleanupMinutes: input.cleanupMinutes,
    staffIds,
    appointments: input.appointments,
    closedDates: input.closedDates,
    now: input.now,
  });

  return { availableDays, availableSlots };
}

function buildConflictReply(
  productName: string,
  selectedDate: string,
  timezone: string,
  slots: Array<{ startsAtUtc: string; label: string }>,
  flow: 'book' | 'reschedule' = 'book',
): string {
  const day = DateTime.fromISO(selectedDate, { zone: timezone });
  const dayLabel = day.isValid ? day.toFormat('dd/MM') : selectedDate;
  const hint = flow === 'reschedule' ? HINT_PICK_NUMBER_BACK : HINT_PICK_NUMBER;

  if (slots.length === 0) {
    if (flow === 'reschedule') {
      return lines(
        `Ese horario ya no está disponible para ${bold(productName)}.`,
        'Tampoco quedan huecos ese día. Elige otro día.',
        '',
        HINT_BACK_STEP,
      );
    }
    return lines(
      `Ese horario ya no está disponible para ${bold(productName)}.`,
      `Tampoco quedan huecos el ${dayLabel}. Elige otro día desde el menú (1).`,
      '',
      HINT_BACK_HOME,
    );
  }

  const slotLines = slots.map(
    (slot, index) => `${optionLabel(index + 1)} ${slot.label}`,
  );
  return lines(
    `Ese horario ya fue tomado. Elige otro para ${bold(productName)} (${dayLabel}):`,
    '',
    ...slotLines,
    '',
    hint,
  );
}

function webhookSecretMatches(provided: string, expected: string): boolean {
  const providedHash = createHash('sha256').update(provided).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

async function processConnectionUpdate(
  notice: NormalizedConnectionUpdate,
): Promise<WebhookProcessResult> {
  const business = await prisma.business.findUnique({
    where: { evolutionInstanceName: notice.instanceName },
    select: { id: true, name: true },
  });

  if (!business) {
    logger.info({ state: notice.state }, 'Estado de WhatsApp de una instancia desconocida');
    return { status: 'ignored' };
  }

  logger.info(
    { businessId: business.id, state: notice.state },
    'Estado de WhatsApp recibido',
  );

  if (notice.state === 'connecting') {
    return { status: 'processed' };
  }

  if (notice.state === 'open') {
    await prisma.business.update({
      where: { id: business.id },
      data: { whatsappCloseNotifiedAt: null },
    });
    return { status: 'processed' };
  }

  const claimedAt = DateTime.utc().toJSDate();
  const claimed = await prisma.business.updateMany({
    where: { id: business.id, whatsappCloseNotifiedAt: null },
    data: { whatsappCloseNotifiedAt: claimedAt },
  });
  if (claimed.count === 0) {
    return { status: 'processed' };
  }

  const owner = await prisma.user.findFirst({
    where: { businessId: business.id, role: 'OWNER' },
    orderBy: { createdAt: 'asc' },
    select: { email: true, name: true },
  });

  if (!owner) {
    logger.warn({ businessId: business.id }, 'No hay dueño para avisar la desconexión');
    await prisma.business.update({
      where: { id: business.id },
      data: { whatsappCloseNotifiedAt: null },
    });
    return { status: 'processed' };
  }

  try {
    await emailSender.sendWhatsappDisconnectedEmail({
      to: owner.email,
      name: owner.name,
      businessName: business.name,
    });
    return { status: 'processed' };
  } catch (err) {
    logger.error({ err, businessId: business.id }, 'Fallo el aviso de desconexión');
    await prisma.business.updateMany({
      where: { id: business.id, whatsappCloseNotifiedAt: claimedAt },
      data: { whatsappCloseNotifiedAt: null },
    });
    return { status: 'processed' };
  }
}

export async function processEvolutionWebhook(
  secret: string,
  body: EvolutionWebhookBody,
): Promise<WebhookProcessResult> {
  if (!webhookSecretMatches(secret, env.WEBHOOK_SECRET)) {
    throw new AppError('Webhook no autorizado', 401, 'WEBHOOK_UNAUTHORIZED');
  }

  if (env.WHATSAPP_PROVIDER !== 'evolution') {
    return { status: 'ignored' };
  }

  const connection = normalizeEvolutionConnection(body);
  if (connection !== null) {
    return processConnectionUpdate(connection);
  }

  const inbound = normalizeEvolutionMessage(body);
  if (!inbound) {
    return { status: 'ignored' };
  }

  return processInboundMessage(inbound);
}

export function verifyMetaSubscription(query: unknown): string {
  const mode = readHubField(query, 'mode');
  const token = readHubField(query, 'verify_token');
  const challenge = readHubField(query, 'challenge');
  const expected = env.WHATSAPP_VERIFY_TOKEN;
  if (
    mode !== 'subscribe' ||
    expected === undefined ||
    token === undefined ||
    challenge === undefined ||
    !webhookSecretMatches(token, expected)
  ) {
    throw new AppError('Webhook no autorizado', 403, 'WEBHOOK_UNAUTHORIZED');
  }

  return challenge;
}

export async function processMetaWebhook(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  body: MetaWebhookBody,
): Promise<WebhookProcessResult> {
  const appSecret = env.WHATSAPP_APP_SECRET;
  if (
    appSecret === undefined ||
    rawBody === undefined ||
    !metaSignatureMatches(rawBody, signatureHeader, appSecret)
  ) {
    throw new AppError('Webhook no autorizado', 401, 'WEBHOOK_UNAUTHORIZED');
  }

  if (env.WHATSAPP_PROVIDER !== 'meta') {
    return { status: 'ignored' };
  }

  const inboundMessages = normalizeMetaMessages(body);
  if (inboundMessages.length === 0) {
    return { status: 'ignored' };
  }

  let result: WebhookProcessResult = { status: 'ignored' };
  for (const inbound of inboundMessages) {
    result = preferWebhookStatus(result, await processInboundMessage(inbound));
  }
  return result;
}

function preferWebhookStatus(
  current: WebhookProcessResult,
  next: WebhookProcessResult,
): WebhookProcessResult {
  if (next.status === 'processed' || current.status === 'ignored') {
    return next;
  }
  if (next.status === 'duplicate' && current.status !== 'processed') {
    return next;
  }
  return current;
}

function readHubField(query: unknown, name: string): string | undefined {
  if (!isRecord(query)) {
    return undefined;
  }

  const hub = query.hub;
  if (isRecord(hub)) {
    const value = hub[name];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }

  const flat = query[`hub.${name}`];
  if (typeof flat === 'string' && flat.length > 0) {
    return flat;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const TYPING_DELAY_MIN_MS = 2000;
const TYPING_DELAY_MAX_MS = 4000;

type BookedAppointment = {
  appointmentId: string;
  staffId: string;
  startsAt: Date;
  productServiceId: string;
};

async function notifyOwnerOfNewAppointment(input: {
  businessId: string;
  businessName: string;
  timezone: string;
  booked: BookedAppointment;
}): Promise<void> {
  const owner = await prisma.user.findFirst({
    where: { businessId: input.businessId, role: 'OWNER' },
    orderBy: { createdAt: 'asc' },
    select: { email: true, name: true },
  });

  if (!owner) {
    logger.warn(
      { businessId: input.businessId, appointmentId: input.booked.appointmentId },
      'No hay dueño para avisar la cita',
    );
    return;
  }

  const [service, person] = await Promise.all([
    prisma.productService.findFirst({
      where: { id: input.booked.productServiceId, businessId: input.businessId },
      select: { name: true },
    }),
    prisma.staff.findFirst({
      where: { id: input.booked.staffId, businessId: input.businessId },
      select: { name: true },
    }),
  ]);

  const local = DateTime.fromJSDate(input.booked.startsAt, { zone: 'utc' })
    .setZone(input.timezone)
    .setLocale('es');
  const whenLabel = local.isValid
    ? local.toFormat("cccc d 'de' LLLL 'a las' HH:mm")
    : input.booked.startsAt.toISOString();

  await emailSender.sendAppointmentConfirmedEmail({
    to: owner.email,
    name: owner.name,
    businessName: input.businessName,
    serviceName: service?.name ?? 'Servicio',
    staffName: person?.name ?? 'el equipo',
    whenLabel,
  });
}

function typingDelayMs(): number {
  const span = TYPING_DELAY_MAX_MS - TYPING_DELAY_MIN_MS + 1;
  return TYPING_DELAY_MIN_MS + Math.floor(Math.random() * span);
}

async function processInboundMessage(
  inbound: NormalizedInboundMessage,
): Promise<WebhookProcessResult> {
  const business = await prisma.business.findUnique({
    where:
      env.WHATSAPP_PROVIDER === 'meta'
        ? { whatsappPhoneNumberId: inbound.instanceName }
        : { evolutionInstanceName: inbound.instanceName },
    select: {
      id: true,
      name: true,
      timezone: true,
      isBotActive: true,
      billingExempt: true,
      paidUntil: true,
      evolutionInstanceName: true,
      whatsappPhoneNumberId: true,
      welcomeMessage: true,
      bookingConfirmationNote: true,
      address: true,
      mapsUrl: true,
      paymentMethods: true,
      handoffTimeoutMinutes: true,
      cleanupMinutes: true,
      hours: {
        select: {
          weekday: true,
          opensAt: true,
          closesAt: true,
          breakStartsAt: true,
          breakEndsAt: true,
        },
        orderBy: { weekday: 'asc' },
      },
      productServices: {
        where: { isAvailable: true },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          currency: true,
          durationMinutes: true,
        },
      },
      staff: {
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!business) {
    if (env.WHATSAPP_PROVIDER === 'meta') {
      logger.warn(
        { phoneNumberId: inbound.instanceName },
        'Número de WhatsApp sin negocio',
      );
    } else {
      logger.warn(
        { instanceName: inbound.instanceName },
        'Instancia Evolution sin negocio',
      );
    }
    return { status: 'ignored' };
  }

  const existing = await prisma.message.findUnique({
    where: { whatsappMessageId: inbound.whatsappMessageId },
    select: { id: true },
  });

  if (existing) {
    return { status: 'duplicate' };
  }

  const now = DateTime.utc();
  const nowJs = now.toJSDate();
  const closures = await listClosuresInWindow(business.id, business.timezone, now, 7);
  const closedDates = closures.map((closure) => closure.date);

  const persisted = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: {
        businessId_phoneNumber: {
          businessId: business.id,
          phoneNumber: inbound.phone,
        },
      },
      create: {
        businessId: business.id,
        phoneNumber: inbound.phone,
        ...(inbound.contactName !== undefined
          ? { name: inbound.contactName }
          : {}),
        lastInteractionAt: nowJs,
      },
      update: {
        ...(inbound.contactName !== undefined
          ? { name: inbound.contactName }
          : {}),
        lastInteractionAt: nowJs,
      },
      select: { id: true },
    });

    const existingConversation = await tx.conversation.findUnique({
      where: { customerId: customer.id },
      select: {
        id: true,
        handoffStatus: true,
        flowStep: true,
        flowContext: true,
        lastMessageAt: true,
      },
    });

    const previousLastMessageAt = existingConversation?.lastMessageAt ?? null;

    let conversation;
    if (!existingConversation) {
      conversation = await tx.conversation.create({
        data: {
          businessId: business.id,
          customerId: customer.id,
          handoffStatus: inbound.fromMe ? 'HUMAN_HANDLING' : 'BOT_HANDLING',
          flowStep: 'MENU',
          lastMessageAt: nowJs,
        },
        select: {
          id: true,
          handoffStatus: true,
          flowStep: true,
          flowContext: true,
        },
      });
    } else {
      conversation = await tx.conversation.update({
        where: { id: existingConversation.id },
        data: {
          lastMessageAt: nowJs,
          ...(inbound.fromMe ? { handoffStatus: 'HUMAN_HANDLING' as const } : {}),
        },
        select: {
          id: true,
          handoffStatus: true,
          flowStep: true,
          flowContext: true,
        },
      });
    }

    await tx.message.create({
      data: {
        conversationId: conversation.id,
        whatsappMessageId: inbound.whatsappMessageId,
        body: inbound.text,
        author: inbound.fromMe ? 'HUMAN' : 'CUSTOMER',
        direction: inbound.fromMe ? 'OUTBOUND' : 'INBOUND',
      },
    });

    let handoffStatus: HandoffStatus = conversation.handoffStatus;
    const flowStep: FlowStep = conversation.flowStep;
    const flowContext = parseFlowContext(conversation.flowContext);
    let handoffTimedOut = false;

    if (
      !inbound.fromMe &&
      handoffStatus === 'HUMAN_HANDLING' &&
      isHandoffTimedOut(
        previousLastMessageAt,
        business.handoffTimeoutMinutes,
        now,
      )
    ) {
      handoffStatus = 'BOT_HANDLING';
      handoffTimedOut = true;
    }

    return {
      conversationId: conversation.id,
      customerId: customer.id,
      handoffStatus,
      flowStep,
      flowContext,
      handoffTimedOut,
      shouldConsiderReply: !inbound.fromMe,
    };
  });

  logger.info(
    {
      businessId: business.id,
      messageId: inbound.whatsappMessageId,
      step: persisted.flowStep,
    },
    'Mensaje entrante procesado',
  );

  if (!persisted.shouldConsiderReply) {
    return { status: 'processed' };
  }

  const products: BotProductInfo[] = business.productServices.map((product) => ({
    id: product.id,
    name: product.name,
    description: product.description,
    price: product.price.toFixed(2),
    currency: product.currency,
    durationMinutes: product.durationMinutes,
  }));

  const staff: BotStaffInfo[] = business.staff.map((person) => ({
    id: person.id,
    name: person.name,
  }));

  let upcomingAppointments: CustomerAppointmentOption[] | undefined;
  if (needsUpcomingAppointments(persisted.flowStep)) {
    const rows = await prisma.appointment.findMany({
      where: {
        businessId: business.id,
        customerId: persisted.customerId,
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { gt: now.toJSDate() },
      },
      orderBy: { startsAt: 'asc' },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        assignAnyStaff: true,
        staffId: true,
        productService: {
          select: { id: true, name: true, durationMinutes: true },
        },
        staff: { select: { name: true, isActive: true } },
      },
    });

    upcomingAppointments = rows.flatMap((row) => {
      const startsAt = DateTime.fromJSDate(row.startsAt, { zone: 'utc' }).toUTC().toISO();
      const endsAt = DateTime.fromJSDate(row.endsAt, { zone: 'utc' }).toUTC().toISO();
      if (startsAt === null || endsAt === null) {
        return [];
      }
      return [
        {
          id: row.id,
          productServiceId: row.productService.id,
          productName: row.productService.name,
          durationMinutes: row.productService.durationMinutes,
          staffId: row.staffId,
          staffName: row.staff.name,
          staffIsActive: row.staff.isActive,
          assignAnyStaff: row.assignAnyStaff,
          startsAt,
          endsAt,
        },
      ];
    });
  }

  let booking: BookingOptions | undefined;
  if (needsBookingData(persisted.flowStep)) {
    const windowStart = now.setZone(business.timezone).startOf('day').toUTC();
    const windowEnd = windowStart.plus({ days: 7 });

    const appointments = await prisma.appointment.findMany({
      where: {
        businessId: business.id,
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { lt: windowEnd.toJSDate() },
        endsAt: { gt: windowStart.toJSDate() },
        ...((isRescheduleStep(persisted.flowStep) ||
          persisted.flowStep === 'APPOINTMENT_ACTION' ||
          persisted.flowStep === 'APPOINTMENT_REMINDER') &&
        persisted.flowContext.appointmentId !== undefined
          ? { id: { not: persisted.flowContext.appointmentId } }
          : {}),
      },
      select: {
        staffId: true,
        startsAt: true,
        endsAt: true,
      },
    });

    booking = buildBookingOptions({
      step: persisted.flowStep,
      context: persisted.flowContext,
      text: inbound.text,
      timezone: business.timezone,
      hours: business.hours,
      products,
      staff,
      appointments,
      closedDates,
      cleanupMinutes: business.cleanupMinutes,
      now,
    });
  }

  const routeResult = routeMessage({
    botActive: business.isBotActive && isServiceActive(business, now),
    handoffStatus: persisted.handoffStatus,
    step: persisted.flowStep,
    context: persisted.flowContext,
    text: inbound.text,
    business: {
      name: business.name,
      timezone: business.timezone,
      welcomeMessage: business.welcomeMessage,
      bookingConfirmationNote: business.bookingConfirmationNote,
      address: business.address,
      mapsUrl: business.mapsUrl,
      paymentMethods: business.paymentMethods,
      cleanupMinutes: business.cleanupMinutes,
      hours: business.hours,
      closures,
    },
    products,
    staff,
    ...(booking !== undefined ? { booking } : {}),
    ...(upcomingAppointments !== undefined ? { upcomingAppointments } : {}),
  });

  if (routeResult.reply === null) {
    if (persisted.handoffTimedOut) {
      await prisma.conversation.update({
        where: { id: persisted.conversationId },
        data: { handoffStatus: 'BOT_HANDLING' },
      });
    }
    return { status: 'processed' };
  }

  let replyText = routeResult.reply;
  let nextStep = routeResult.step;
  let nextContext = routeResult.context;

  if (routeResult.appointment !== undefined) {
    const intent: AppointmentIntent = routeResult.appointment;
    try {
      const booked = await prisma.$transaction(async (tx): Promise<BookedAppointment> => {
        const startsAt = DateTime.fromISO(intent.startsAt, { zone: 'utc' }).toJSDate();
        const endsAt = DateTime.fromISO(intent.endsAt, { zone: 'utc' }).toJSDate();
        if (await isInstantOnClosure(tx, business.id, startsAt, business.timezone)) {
          throw new SlotTakenError();
        }
        const assignAny = intent.assignAnyStaff === true;
        if (!assignAny && intent.staffId === undefined) {
          throw new SlotTakenError();
        }

        const candidates = await tx.staff.findMany({
          where: {
            businessId: business.id,
            isActive: true,
            ...(assignAny || intent.staffId === undefined
              ? {}
              : { id: intent.staffId }),
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true },
        });

        const busy =
          candidates.length === 0
            ? []
            : await tx.appointment.findMany({
                where: {
                  businessId: business.id,
                  staffId: { in: candidates.map((person) => person.id) },
                  status: { in: ['PENDING', 'CONFIRMED'] },
                  startsAt: { lt: endsAt },
                  endsAt: { gt: startsAt },
                },
                select: {
                  staffId: true,
                  startsAt: true,
                  endsAt: true,
                },
              });

        const chosen = candidates.find((person) => {
          const own = busy.filter((appointment) => appointment.staffId === person.id);
          return !rangesOverlap(startsAt, endsAt, own);
        });

        if (!chosen) {
          throw new SlotTakenError();
        }

        const created = await tx.appointment.create({
          data: {
            businessId: business.id,
            customerId: persisted.customerId,
            productServiceId: intent.productServiceId,
            staffId: chosen.id,
            startsAt,
            endsAt,
            status: 'CONFIRMED',
            assignAnyStaff: intent.assignAnyStaff === true,
          },
          select: { id: true },
        });

        return {
          appointmentId: created.id,
          staffId: chosen.id,
          startsAt,
          productServiceId: intent.productServiceId,
        };
      });

      try {
        await notifyOwnerOfNewAppointment({
          businessId: business.id,
          businessName: business.name,
          timezone: business.timezone,
          booked,
        });
      } catch (err) {
        logger.error(
          { err, businessId: business.id, appointmentId: booked.appointmentId },
          'Fallo el aviso de cita',
        );
      }
    } catch (err) {
      const slotTaken =
        err instanceof SlotTakenError ||
        (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002');
      if (slotTaken) {
        logger.warn(
          { businessId: business.id, messageId: inbound.whatsappMessageId },
          'Conflicto de horario al crear cita',
        );

        const selectedDate = persisted.flowContext.selectedDate;
        const durationMinutes = persisted.flowContext.durationMinutes;
        const productName = persisted.flowContext.productName ?? 'servicio';
        const conflictStaffIds =
          persisted.flowContext.assignAnyStaff === true
            ? staff.map((person) => person.id)
            : persisted.flowContext.staffId !== undefined
              ? [persisted.flowContext.staffId]
              : staff.length === 1
                ? [staff[0]!.id]
                : [];

        let conflictSlots: Array<{ startsAtUtc: string; label: string }> = [];
        if (
          selectedDate !== undefined &&
          durationMinutes !== undefined &&
          conflictStaffIds.length > 0
        ) {
          const windowStart = now
            .setZone(business.timezone)
            .startOf('day')
            .toUTC();
          const windowEnd = windowStart.plus({ days: 7 });
          const appointments = await prisma.appointment.findMany({
            where: {
              businessId: business.id,
              staffId: { in: conflictStaffIds },
              status: { in: ['PENDING', 'CONFIRMED'] },
              startsAt: { lt: windowEnd.toJSDate() },
              endsAt: { gt: windowStart.toJSDate() },
            },
            select: { staffId: true, startsAt: true, endsAt: true },
          });
          conflictSlots = listAvailableSlotsForStaff({
            timezone: business.timezone,
            date: selectedDate,
            hours: business.hours,
            durationMinutes,
            cleanupMinutes: business.cleanupMinutes,
            staffIds: conflictStaffIds,
            appointments,
            closedDates,
            now,
          });
        }

        replyText = buildConflictReply(
          productName,
          selectedDate ?? '',
          business.timezone,
          conflictSlots,
        );
        nextStep = 'BOOK_SLOT';
        nextContext = toFlowContext({
          productServiceId: persisted.flowContext.productServiceId,
          productName: persisted.flowContext.productName,
          durationMinutes: persisted.flowContext.durationMinutes,
          staffId: persisted.flowContext.staffId,
          staffName: persisted.flowContext.staffName,
          assignAnyStaff: persisted.flowContext.assignAnyStaff,
          selectedDate: persisted.flowContext.selectedDate,
          offeredSlots: conflictSlots.map((slot) => slot.startsAtUtc),
        });
      } else {
        throw err;
      }
    }
  }

  if (routeResult.appointmentChange !== undefined) {
    const change = routeResult.appointmentChange;
    let outcome: { ok: true } | { ok: false; reason: 'NOT_ACTIVE' | 'SLOT_TAKEN' };
    if (change.type === 'cancel') {
      outcome = await cancelCustomerAppointment({
        businessId: business.id,
        customerId: persisted.customerId,
        appointmentId: change.appointmentId,
        now: now.toJSDate(),
      });
    } else if (change.type === 'confirm') {
      outcome = await confirmCustomerAppointment({
        businessId: business.id,
        customerId: persisted.customerId,
        appointmentId: change.appointmentId,
        now: now.toJSDate(),
      });
    } else {
      const startsAt = DateTime.fromISO(change.startsAt, { zone: 'utc' });
      const endsAt = DateTime.fromISO(change.endsAt, { zone: 'utc' });
      if (!startsAt.isValid || !endsAt.isValid) {
        outcome = { ok: false, reason: 'NOT_ACTIVE' };
      } else {
        outcome = await rescheduleCustomerAppointment({
          businessId: business.id,
          customerId: persisted.customerId,
          appointmentId: change.appointmentId,
          startsAt: startsAt.toJSDate(),
          endsAt: endsAt.toJSDate(),
          ...(change.staffId !== undefined ? { staffId: change.staffId } : {}),
          assignAnyStaff: change.assignAnyStaff === true,
          now: now.toJSDate(),
        });
      }
    }

    if (!outcome.ok && outcome.reason === 'NOT_ACTIVE') {
      replyText = lines('Esa cita ya no está vigente.', '', HINT_BACK_HOME);
      nextStep = 'MENU';
      nextContext = {};
    } else if (!outcome.ok) {
      const selectedDate = persisted.flowContext.selectedDate;
      const durationMinutes = persisted.flowContext.durationMinutes;
      const productName = persisted.flowContext.productName ?? 'servicio';
      const conflictStaffIds =
        persisted.flowContext.assignAnyStaff === true
          ? staff.map((person) => person.id)
          : persisted.flowContext.staffId !== undefined
            ? [persisted.flowContext.staffId]
            : [];

      let conflictSlots: Array<{ startsAtUtc: string; label: string }> = [];
      if (
        selectedDate !== undefined &&
        durationMinutes !== undefined &&
        conflictStaffIds.length > 0
      ) {
        const windowStart = now.setZone(business.timezone).startOf('day').toUTC();
        const windowEnd = windowStart.plus({ days: 7 });
        const appointments = await prisma.appointment.findMany({
          where: {
            businessId: business.id,
            staffId: { in: conflictStaffIds },
            status: { in: ['PENDING', 'CONFIRMED'] },
            startsAt: { lt: windowEnd.toJSDate() },
            endsAt: { gt: windowStart.toJSDate() },
            id: { not: change.appointmentId },
          },
          select: { staffId: true, startsAt: true, endsAt: true },
        });
        conflictSlots = listAvailableSlotsForStaff({
          timezone: business.timezone,
          date: selectedDate,
          hours: business.hours,
          durationMinutes,
          cleanupMinutes: business.cleanupMinutes,
          staffIds: conflictStaffIds,
          appointments,
          closedDates,
          now,
        });
      }

      replyText = buildConflictReply(
        productName,
        selectedDate ?? '',
        business.timezone,
        conflictSlots,
        'reschedule',
      );
      nextStep = conflictSlots.length === 0 ? 'RESCHEDULE_DATE' : 'RESCHEDULE_SLOT';
      nextContext = toFlowContext({
        productServiceId: persisted.flowContext.productServiceId,
        productName: persisted.flowContext.productName,
        durationMinutes: persisted.flowContext.durationMinutes,
        staffId: persisted.flowContext.staffId,
        staffName: persisted.flowContext.staffName,
        assignAnyStaff: persisted.flowContext.assignAnyStaff,
        selectedDate: persisted.flowContext.selectedDate,
        offeredSlots: conflictSlots.map((slot) => slot.startsAtUtc),
        appointmentId: change.appointmentId,
        offeredAppointmentIds: persisted.flowContext.offeredAppointmentIds,
      });
    }
  }

  try {
    let destination = inbound.replyJid ?? inbound.phone;
    if (env.WHATSAPP_PROVIDER === 'evolution' && inbound.replyJid === undefined) {
      // Evolution 2.3.7 copia remoteJidAlt sobre remoteJid antes del webhook
      // y el @lid solo queda en el mensaje que ya guardó.
      try {
        const storedLid = await evolutionMessenger.findReplyJid({
          instanceName: business.evolutionInstanceName,
          messageId: inbound.whatsappMessageId,
        });
        if (storedLid !== undefined) {
          destination = storedLid;
        }
      } catch (err) {
        logger.warn(
          {
            err,
            businessId: business.id,
            messageId: inbound.whatsappMessageId,
          },
          'No se pudo resolver el lid del chat',
        );
      }
    }

    const messenger =
      env.WHATSAPP_PROVIDER === 'meta' ? metaMessenger : evolutionMessenger;
    const sent = await messenger.sendText({
      instanceName: business.evolutionInstanceName,
      phoneNumberId: business.whatsappPhoneNumberId,
      phone: destination,
      text: replyText,
      ...(env.WHATSAPP_PROVIDER === 'evolution' ? { delayMs: typingDelayMs() } : {}),
    });

    await prisma.$transaction(async (tx) => {
      await tx.message.create({
        data: {
          conversationId: persisted.conversationId,
          whatsappMessageId: sent.whatsappMessageId,
          body: replyText,
          author: 'BOT',
          direction: 'OUTBOUND',
        },
      });

      await tx.conversation.update({
        where: { id: persisted.conversationId },
        data: {
          flowStep: nextStep,
          flowContext: nextContext,
          lastMessageAt: DateTime.utc().toJSDate(),
          ...(persisted.handoffTimedOut
            ? { handoffStatus: 'BOT_HANDLING' as const }
            : {}),
          ...(routeResult.handoffStatus !== undefined
            ? { handoffStatus: routeResult.handoffStatus }
            : {}),
        },
      });
    });
  } catch (err) {
    logger.error(
      {
        err,
        businessId: business.id,
        messageId: inbound.whatsappMessageId,
        step: nextStep,
      },
      'Fallo el envío de la respuesta del bot',
    );

    if (routeResult.appointment !== undefined && nextStep === 'MENU') {
      // Cupo ya tomado: persistir el paso aunque falle el envío.
      try {
        await prisma.conversation.update({
          where: { id: persisted.conversationId },
          data: {
            flowStep: nextStep,
            flowContext: nextContext,
          },
        });
      } catch (persistErr) {
        logger.error(
          { err: persistErr, businessId: business.id },
          'Fallo al persistir el estado tras crear la cita',
        );
      }
    }
  }

  return { status: 'processed' };
}
