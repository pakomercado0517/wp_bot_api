import { z } from 'zod';
import type {
  AppointmentStatus,
  FlowStep,
  HandoffStatus,
  MessageAuthor,
  MessageDirection,
} from '../generated/prisma/client.js';

export const conversationIdParamsSchema = z.object({
  id: z.string().min(1),
});

export type ConversationIdParams = z.infer<typeof conversationIdParamsSchema>;

export type ConversationCustomerSummary = {
  id: string;
  name: string | null;
  phoneNumber: string;
};

export type ConversationAppointmentSummary = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  serviceName: string;
  staffName: string;
};

export type ConversationListItem = {
  id: string;
  handoffStatus: HandoffStatus;
  flowStep: FlowStep;
  lastMessageAt: Date | null;
  createdAt: Date;
  customer: ConversationCustomerSummary;
  appointment: ConversationAppointmentSummary | null;
};

export type ConversationMessageItem = {
  id: string;
  whatsappMessageId: string;
  body: string;
  author: MessageAuthor;
  direction: MessageDirection;
  createdAt: Date;
};

export type ConversationHandoffResult = {
  id: string;
  handoffStatus: HandoffStatus;
  flowStep: FlowStep;
  lastMessageAt: Date | null;
};
