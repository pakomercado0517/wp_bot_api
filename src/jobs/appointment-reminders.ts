import { DateTime } from 'luxon';
import { Prisma } from '../generated/prisma/client.js';
import { decideReminder, type ReminderKind } from '../bot/reminders.js';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { evolutionMessenger } from '../lib/whatsapp/evolution-client.js';
import { metaMessenger } from '../lib/whatsapp/meta-client.js';
import { serviceActiveWhere } from '../modules/billing/access.js';

export const REMINDER_POLL_MS = 5 * 60 * 1000;

const activeStatuses = ['PENDING', 'CONFIRMED'] as const;

type DueAppointment = {
  id: string;
  businessId: string;
  startsAt: Date;
  assignAnyStaff: boolean;
  staffId: string;
  reminder24hSentAt: Date | null;
  reminder2hSentAt: Date | null;
  business: {
    timezone: string;
    evolutionInstanceName: string;
    whatsappPhoneNumberId: string | null;
  };
  customer: {
    name: string | null;
    phoneNumber: string;
    conversation: { id: string } | null;
  };
  productService: {
    id: string;
    name: string;
    durationMinutes: number;
  };
  staff: {
    name: string;
  };
};

function reminderFlowContext(appointment: DueAppointment): Prisma.InputJsonObject {
  if (appointment.assignAnyStaff) {
    return {
      appointmentId: appointment.id,
      offeredAppointmentIds: [appointment.id],
      productServiceId: appointment.productService.id,
      productName: appointment.productService.name,
      durationMinutes: appointment.productService.durationMinutes,
      assignAnyStaff: true,
    };
  }

  return {
    appointmentId: appointment.id,
    offeredAppointmentIds: [appointment.id],
    productServiceId: appointment.productService.id,
    productName: appointment.productService.name,
    durationMinutes: appointment.productService.durationMinutes,
    staffId: appointment.staffId,
    staffName: appointment.staff.name,
  };
}

async function claimReminder(
  appointment: DueAppointment,
  kind: ReminderKind,
  sentAt: Date,
): Promise<boolean> {
  const claimed = await prisma.appointment.updateMany({
    where: {
      id: appointment.id,
      businessId: appointment.businessId,
      status: { in: [...activeStatuses] },
      ...(kind === '24h'
        ? { reminder24hSentAt: null }
        : { reminder2hSentAt: null }),
    },
    data:
      kind === '24h'
        ? { reminder24hSentAt: sentAt }
        : { reminder2hSentAt: sentAt },
  });
  return claimed.count === 1;
}

async function releaseReminder(
  appointment: DueAppointment,
  kind: ReminderKind,
  sentAt: Date,
): Promise<void> {
  await prisma.appointment.updateMany({
    where: {
      id: appointment.id,
      businessId: appointment.businessId,
      ...(kind === '24h'
        ? { reminder24hSentAt: sentAt }
        : { reminder2hSentAt: sentAt }),
    },
    data:
      kind === '24h'
        ? { reminder24hSentAt: null }
        : { reminder2hSentAt: null },
  });
}

async function deliverReminder(
  appointment: DueAppointment,
  now: DateTime,
): Promise<void> {
  const conversation = appointment.customer.conversation;
  const phone = appointment.customer.phoneNumber.trim();
  if (conversation === null || phone.length === 0) {
    return;
  }

  const decision = decideReminder({
    startsAt: DateTime.fromJSDate(appointment.startsAt, { zone: 'utc' }),
    timezone: appointment.business.timezone,
    customerName: appointment.customer.name,
    serviceName: appointment.productService.name,
    reminder24hSentAt:
      appointment.reminder24hSentAt === null
        ? null
        : DateTime.fromJSDate(appointment.reminder24hSentAt, { zone: 'utc' }),
    reminder2hSentAt:
      appointment.reminder2hSentAt === null
        ? null
        : DateTime.fromJSDate(appointment.reminder2hSentAt, { zone: 'utc' }),
    now,
  });
  if (decision === null) {
    return;
  }

  const sentAt = now.toUTC().toJSDate();
  const claimed = await claimReminder(appointment, decision.kind, sentAt);
  if (!claimed) {
    return;
  }

  try {
    const messenger =
      env.WHATSAPP_PROVIDER === 'meta' ? metaMessenger : evolutionMessenger;
    const sent = await messenger.sendText({
      instanceName: appointment.business.evolutionInstanceName,
      phoneNumberId: appointment.business.whatsappPhoneNumberId,
      phone,
      text: decision.text,
    });

    await prisma.$transaction(async (tx) => {
      await tx.message.create({
        data: {
          conversationId: conversation.id,
          whatsappMessageId: sent.whatsappMessageId,
          body: decision.text,
          author: 'BOT',
          direction: 'OUTBOUND',
        },
      });
      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          flowStep: 'APPOINTMENT_REMINDER',
          flowContext: reminderFlowContext(appointment),
          lastMessageAt: DateTime.utc().toJSDate(),
        },
      });
    });

    logger.info(
      {
        businessId: appointment.businessId,
        appointmentId: appointment.id,
        messageId: sent.whatsappMessageId,
        kind: decision.kind,
      },
      'Recordatorio de cita enviado',
    );
  } catch (err) {
    logger.error(
      {
        err,
        businessId: appointment.businessId,
        appointmentId: appointment.id,
        kind: decision.kind,
      },
      'Fallo el envío del recordatorio de cita',
    );
    try {
      await releaseReminder(appointment, decision.kind, sentAt);
    } catch (releaseErr) {
      logger.error(
        {
          err: releaseErr,
          businessId: appointment.businessId,
          appointmentId: appointment.id,
          kind: decision.kind,
        },
        'Fallo al liberar la marca del recordatorio',
      );
    }
  }
}

export async function runAppointmentReminders(now = DateTime.utc()): Promise<void> {
  const windowEnd = now.plus({ hours: 24 }).toJSDate();
  const twoHours = now.plus({ hours: 2 }).toJSDate();
  const due = await prisma.appointment.findMany({
    where: {
      status: { in: [...activeStatuses] },
      startsAt: { gt: now.toJSDate(), lte: windowEnd },
      business: { isBotActive: true, ...serviceActiveWhere(now) },
      customer: {
        conversation: { is: { handoffStatus: 'BOT_HANDLING' } },
      },
      OR: [
        { reminder2hSentAt: null, startsAt: { lte: twoHours } },
        { reminder24hSentAt: null, startsAt: { gt: twoHours } },
      ],
    },
    select: {
      id: true,
      businessId: true,
      startsAt: true,
      assignAnyStaff: true,
      staffId: true,
      reminder24hSentAt: true,
      reminder2hSentAt: true,
      business: {
        select: {
          timezone: true,
          evolutionInstanceName: true,
          whatsappPhoneNumberId: true,
        },
      },
      customer: {
        select: {
          name: true,
          phoneNumber: true,
          conversation: { select: { id: true } },
        },
      },
      productService: {
        select: { id: true, name: true, durationMinutes: true },
      },
      staff: { select: { name: true } },
    },
  });

  for (const appointment of due) {
    await deliverReminder(appointment, now);
  }
}

export function startAppointmentReminders(): () => void {
  const tick = (): void => {
    void runAppointmentReminders().catch((err: unknown) => {
      logger.error({ err }, 'Fallo el barrido de recordatorios de cita');
    });
  };

  tick();
  const timer = setInterval(tick, REMINDER_POLL_MS);
  return () => {
    clearInterval(timer);
  };
}
