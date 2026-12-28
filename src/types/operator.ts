import { z } from 'zod';
import type { BillingStatus } from './billing.js';
import type { WhatsappConnectionState } from './whatsapp.js';

export const operatorBusinessIdParamsSchema = z.object({
  businessId: z.string().min(1, 'El negocio es obligatorio'),
});

export type OperatorBusinessIdParams = z.infer<typeof operatorBusinessIdParamsSchema>;

export type RegistrationInviteResponse = {
  inviteUrl: string;
  expiresAt: Date;
};

export type OperatorBusinessListItem = {
  id: string;
  name: string;
  ownerEmail: string;
  createdAt: Date;
  isBotActive: boolean;
  billingStatus: BillingStatus;
  paidUntil: Date | null;
};

export type OperatorWhatsappStatus = {
  evolutionInstanceName: string;
  state: WhatsappConnectionState;
  qr: null;
};
