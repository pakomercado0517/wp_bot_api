import { env } from '../../config/env.js';
import { logger } from '../logger.js';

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

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

class DefaultEmailSender implements EmailSender {
  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    const verifyUrl = `${env.APP_URL}/verify-email?token=${encodeURIComponent(input.token)}`;

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Verifica tu correo electrónico',
        html: `<p>Hola ${escapeHtml(input.name)},</p><p>Verifica tu correo haciendo clic aquí: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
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
    const resetUrl = `${env.APP_URL}/reset-password?token=${encodeURIComponent(input.token)}`;

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Recupera tu contraseña',
        html: `<p>Hola ${escapeHtml(input.name)},</p><p>Restablece tu contraseña aquí: <a href="${resetUrl}">${resetUrl}</a></p>`,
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
    const businessName = escapeHtml(input.businessName);
    const name = escapeHtml(input.name);
    const panelUrl = env.APP_URL;

    if (canSendEmail()) {
      const sent = await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'WhatsApp se desconectó',
        html: `<p>Hola ${name},</p><p>WhatsApp de ${businessName} se desconectó. Vuelve a conectarlo desde el panel: <a href="${panelUrl}">${panelUrl}</a></p>`,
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
    const confirmUrl = `${env.APP_URL}/confirm-email?token=${encodeURIComponent(input.token)}`;

    if (canSendEmail()) {
      await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Confirma tu nuevo correo',
        html: `<p>Hola ${escapeHtml(input.name)},</p><p>Confirma este correo para usarlo al iniciar sesión: <a href="${confirmUrl}">${confirmUrl}</a></p>`,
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
    const name = escapeHtml(input.name);
    const businessName = escapeHtml(input.businessName);
    const serviceName = escapeHtml(input.serviceName);
    const staffName = escapeHtml(input.staffName);
    const whenLabel = escapeHtml(input.whenLabel);
    const panelUrl = `${env.APP_URL}/panel/agenda`;

    if (canSendEmail()) {
      const sent = await sendViaBrevo({
        to: input.to,
        toName: input.name,
        subject: 'Nueva reservación',
        html: `<p>Hola ${name},</p><p>Hay una nueva reservación en ${businessName}.</p><p>Servicio: ${serviceName}<br>Con: ${staffName}<br>Cuándo: ${whenLabel}</p><p>Revisa la agenda en el panel: <a href="${panelUrl}">${panelUrl}</a></p>`,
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
