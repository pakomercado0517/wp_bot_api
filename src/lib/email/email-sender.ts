import { env } from '../../config/env.js';
import { logger } from '../logger.js';
import {
  renderAppointmentConfirmedEmail,
  renderEmailChangeEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
  renderWhatsappDisconnectedEmail,
} from './templates.js';

export type SendVerificationEmailInput = {
  to: string;
  name: string;
  token: string;
};

export type SendPasswordResetEmailInput = {
  to: string;
  name: string;
  token: string;
};

export type SendWhatsappDisconnectedEmailInput = {
  to: string;
  name: string;
  businessName: string;
};

export type SendEmailChangeEmailInput = {
  to: string;
  name: string;
  token: string;
};

export type SendAppointmentConfirmedEmailInput = {
  to: string;
  name: string;
  businessName: string;
  serviceName: string;
  staffName: string;
  whenLabel: string;
};

export interface EmailSender {
  sendVerificationEmail(input: SendVerificationEmailInput): Promise<void>;
  sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void>;
  sendWhatsappDisconnectedEmail(
    input: SendWhatsappDisconnectedEmailInput,
  ): Promise<void>;
  sendEmailChangeEmail(input: SendEmailChangeEmailInput): Promise<void>;
  sendAppointmentConfirmedEmail(
    input: SendAppointmentConfirmedEmailInput,
  ): Promise<void>;
}

function canSendEmail(): boolean {
  return (
    env.BREVO_API_KEY !== undefined &&
    env.EMAIL_FROM !== undefined &&
    env.BREVO_SENDER_NAME !== undefined
  );
}

async function sendViaBrevo(payload: {
  to: string;
  toName: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const apiKey = env.BREVO_API_KEY;
  const fromEmail = env.EMAIL_FROM;
  const fromName = env.BREVO_SENDER_NAME;
  if (apiKey === undefined || fromEmail === undefined || fromName === undefined) {
    return false;
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: payload.to, name: payload.toName }],
      subject: payload.subject,
      htmlContent: payload.html,
      textContent: payload.text,
    }),
  });

  if (!response.ok) {
    logger.error(
      { status: response.status, to: payload.to },
      'Error al enviar correo vía Brevo',
    );
    return false;
  }

  return true;
}

class DefaultEmailSender implements EmailSender {
  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    const verifyUrl = `${env.PANEL_URL}/verify-email?token=${encodeURIComponent(input.token)}`;
    const rendered = renderVerificationEmail({
      name: input.name,
      actionUrl: verifyUrl,
    });

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Verifica tu correo electrónico',
        html: rendered.html,
        text: rendered.text,
      });
      return;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        { to: input.to, verifyUrl },
        'Email de verificación (modo desarrollo)',
      );
    }
  }

  async sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void> {
    const resetUrl = `${env.PANEL_URL}/reset-password?token=${encodeURIComponent(input.token)}`;
    const rendered = renderPasswordResetEmail({
      name: input.name,
      actionUrl: resetUrl,
    });

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Recupera tu contraseña',
        html: rendered.html,
        text: rendered.text,
      });
      return;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        { to: input.to, resetUrl },
        'Email de recuperación de contraseña (modo desarrollo)',
      );
    }
  }

  async sendWhatsappDisconnectedEmail(
    input: SendWhatsappDisconnectedEmailInput,
  ): Promise<void> {
    const rendered = renderWhatsappDisconnectedEmail({
      name: input.name,
      businessName: input.businessName,
      panelUrl: env.PANEL_URL,
    });

    if (canSendEmail()) {
      const sent = await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'WhatsApp se desconectó',
        html: rendered.html,
        text: rendered.text,
      });
      if (!sent) {
        throw new Error('No se pudo enviar el aviso de desconexión');
      }
      return;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        { to: input.to },
        'Aviso de WhatsApp desconectado (modo desarrollo)',
      );
      return;
    }

    throw new Error('No se pudo enviar el aviso de desconexión');
  }

  async sendEmailChangeEmail(input: SendEmailChangeEmailInput): Promise<void> {
    const confirmUrl = `${env.PANEL_URL}/confirm-email?token=${encodeURIComponent(input.token)}`;
    const rendered = renderEmailChangeEmail({
      name: input.name,
      actionUrl: confirmUrl,
    });

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Confirma tu nuevo correo',
        html: rendered.html,
        text: rendered.text,
      });
      return;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info(
        { to: input.to, confirmUrl },
        'Email de cambio de correo (modo desarrollo)',
      );
    }
  }

  async sendAppointmentConfirmedEmail(
    input: SendAppointmentConfirmedEmailInput,
  ): Promise<void> {
    const rendered = renderAppointmentConfirmedEmail({
      name: input.name,
      businessName: input.businessName,
      serviceName: input.serviceName,
      staffName: input.staffName,
      whenLabel: input.whenLabel,
      agendaUrl: `${env.PANEL_URL}/panel/agenda`,
    });

    if (canSendEmail()) {
      const sent = await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Nueva reservación',
        html: rendered.html,
        text: rendered.text,
      });
      if (!sent) {
        throw new Error('No se pudo enviar el aviso de cita');
      }
      return;
    }

    if (env.NODE_ENV !== 'production') {
      logger.info({ to: input.to }, 'Aviso de cita (modo desarrollo)');
      return;
    }

    throw new Error('No se pudo enviar el aviso de cita');
  }
}

export const emailSender: EmailSender = new DefaultEmailSender();
