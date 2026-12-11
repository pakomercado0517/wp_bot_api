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

export interface EmailSender {
  sendVerificationEmail(input: SendVerificationEmailInput): Promise<void>;
  sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<void>;
  sendWhatsappDisconnectedEmail(
    input: SendWhatsappDisconnectedEmailInput,
  ): Promise<void>;
}

async function sendViaResend(payload: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
    }),
  });

  if (!response.ok) {
    logger.error(
      { status: response.status, to: payload.to },
      'Error al enviar correo vía Resend',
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

    if (env.RESEND_API_KEY && env.EMAIL_FROM) {
      await sendViaResend({
        to: input.to,
        subject: 'Verifica tu correo electrónico',
        html: `<p>Hola ${input.name},</p><p>Verifica tu correo haciendo clic aquí: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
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

    if (env.RESEND_API_KEY && env.EMAIL_FROM) {
      await sendViaResend({
        to: input.to,
        subject: 'Recupera tu contraseña',
        html: `<p>Hola ${input.name},</p><p>Restablece tu contraseña aquí: <a href="${resetUrl}">${resetUrl}</a></p>`,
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

    if (env.RESEND_API_KEY && env.EMAIL_FROM) {
      const sent = await sendViaResend({
        to: input.to,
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
}

export const emailSender: EmailSender = new DefaultEmailSender();
