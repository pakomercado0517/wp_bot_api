import { DateTime } from 'luxon';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { AppError } from '../../middleware/error-handler.js';
import type {
  ConversationAppointmentSummary,
  ConversationHandoffResult,
  ConversationListItem,
  ConversationMessageItem,
} from '../../types/conversations.js';

const conversationListSelect = {
  id: true,
  handoffStatus: true,
  flowStep: true,
  lastMessageAt: true,
  createdAt: true,
  customer: {
    select: {
      id: true,
      name: true,
      phoneNumber: true,
    },
  },
} as const;

const handoffSelect = {
  id: true,
  handoffStatus: true,
  flowStep: true,
  lastMessageAt: true,
} as const;

const messageSelect = {
  id: true,
  whatsappMessageId: true,
  body: true,
  author: true,
  direction: true,
  createdAt: true,
} as const;

async function findOwnedConversation(conversationId: string, businessId: string) {
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, businessId },
    select: handoffSelect,
  });

  if (!conversation) {
    throw new AppError('Conversación no encontrada', 404, 'CONVERSATION_NOT_FOUND');
  }

  return conversation;
}

const appointmentSummarySelect = {
  id: true,
  customerId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  productService: {
    select: { name: true },
  },
  staff: {
    select: { name: true },
  },
} as const;

type AppointmentSummaryRow = {
  id: string;
  customerId: string;
  startsAt: Date;
  endsAt: Date;
  status: ConversationAppointmentSummary['status'];
  productService: { name: string };
  staff: { name: string };
};

function toUtcIso(value: Date): string {
  const iso = DateTime.fromJSDate(value, { zone: 'utc' }).toUTC().toISO();
  if (iso === null) {
    throw new AppError('Fecha de cita inválida', 500, 'INTERNAL_ERROR');
  }
  return iso;
}

function toAppointmentSummary(row: AppointmentSummaryRow): ConversationAppointmentSummary {
  return {
    id: row.id,
    startsAt: toUtcIso(row.startsAt),
    endsAt: toUtcIso(row.endsAt),
    status: row.status,
    serviceName: row.productService.name,
    staffName: row.staff.name,
  };
}

function firstByCustomer(rows: AppointmentSummaryRow[]): Map<string, AppointmentSummaryRow> {
  const byCustomer = new Map<string, AppointmentSummaryRow>();
  for (const row of rows) {
    if (!byCustomer.has(row.customerId)) {
      byCustomer.set(row.customerId, row);
    }
  }
  return byCustomer;
}

export async function listConversationsService(
  businessId: string,
): Promise<ConversationListItem[]> {
  const conversations = await prisma.conversation.findMany({
    where: { businessId },
    select: conversationListSelect,
    orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
  });

  const customerIds = conversations.map((conversation) => conversation.customer.id);
  if (customerIds.length === 0) {
    return conversations.map((conversation) => ({ ...conversation, appointment: null }));
  }

  const now = DateTime.utc().toJSDate();
  const [upcomingRows, latestRows] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        businessId,
        customerId: { in: customerIds },
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { gte: now },
      },
      orderBy: { startsAt: 'asc' },
      select: appointmentSummarySelect,
    }),
    prisma.appointment.findMany({
      where: {
        businessId,
        customerId: { in: customerIds },
      },
      orderBy: { startsAt: 'desc' },
      select: appointmentSummarySelect,
    }),
  ]);

  const upcomingByCustomer = firstByCustomer(upcomingRows);
  const latestByCustomer = firstByCustomer(latestRows);

  return conversations.map((conversation) => {
    const row =
      upcomingByCustomer.get(conversation.customer.id) ??
      latestByCustomer.get(conversation.customer.id);
    return {
      ...conversation,
      appointment: row === undefined ? null : toAppointmentSummary(row),
    };
  });
}

export async function listMessagesService(
  conversationId: string,
  businessId: string,
): Promise<ConversationMessageItem[]> {
  await findOwnedConversation(conversationId, businessId);

  return prisma.message.findMany({
    where: { conversationId },
    select: messageSelect,
    orderBy: { createdAt: 'asc' },
  });
}

export async function takeHandoffService(
  conversationId: string,
  businessId: string,
): Promise<ConversationHandoffResult> {
  await findOwnedConversation(conversationId, businessId);

  const updated = await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      handoffStatus: 'HUMAN_HANDLING',
      lastMessageAt: DateTime.utc().toJSDate(),
    },
    select: handoffSelect,
  });

  logger.info(
    { businessId, conversationId, handoffStatus: updated.handoffStatus },
    'Handoff tomado por humano',
  );

  return updated;
}

export async function returnHandoffService(
  conversationId: string,
  businessId: string,
): Promise<ConversationHandoffResult> {
  await findOwnedConversation(conversationId, businessId);

  const updated = await prisma.conversation.update({
    where: { id: conversationId },
    data: { handoffStatus: 'BOT_HANDLING' },
    select: handoffSelect,
  });

  logger.info(
    { businessId, conversationId, handoffStatus: updated.handoffStatus },
    'Handoff devuelto al bot',
  );

  return updated;
}
