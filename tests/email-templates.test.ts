import { describe, expect, it } from 'vitest';
import {
  renderAppointmentConfirmedEmail,
  renderEmailChangeEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
  renderWhatsappDisconnectedEmail,
} from '../src/lib/email/templates.js';

describe('email templates', () => {
  it('renders the verification email with the real name and panel link', () => {
    const rendered = renderVerificationEmail({
      name: 'Ana Pérez',
      actionUrl: 'https://panel.example.com/verify-email?token=abc',
    });

    expect(rendered.html).toContain('Verifica tu correo electrónico');
    expect(rendered.html).toContain('/brand/tresassist-logo.png');
    expect(rendered.html).toContain('alt="TresAssist"');
    expect(rendered.html).toContain('http://api.test/brand/tresassist-logo.png');
    expect(rendered.html).toContain('Hola Ana Pérez,');
    expect(rendered.html).toContain('Verificar correo');
    expect(rendered.html).toContain(
      'https://panel.example.com/verify-email?token=abc',
    );
    expect(rendered.html).not.toContain('panel.ejemplo.com');
    expect(rendered.text).toContain(
      'Verificar correo: https://panel.example.com/verify-email?token=abc',
    );
  });

  it('escapes html in names and business data', () => {
    const rendered = renderWhatsappDisconnectedEmail({
      name: '<script>alert(1)</script>',
      businessName: 'Barbería <Centro>',
      panelUrl: 'https://panel.example.com',
    });

    expect(rendered.html).toContain('Hola &lt;script&gt;alert(1)&lt;/script&gt;,');
    expect(rendered.html).toContain('Barbería &lt;Centro&gt;');
    expect(rendered.html).not.toContain('<script>alert(1)</script>');
  });

  it('renders password reset, email change, disconnect and booking emails', () => {
    const reset = renderPasswordResetEmail({
      name: 'Ana Pérez',
      actionUrl: 'https://panel.example.com/reset-password?token=abc',
    });
    const change = renderEmailChangeEmail({
      name: 'Ana Pérez',
      actionUrl: 'https://panel.example.com/confirm-email?token=abc',
    });
    const disconnected = renderWhatsappDisconnectedEmail({
      name: 'Ana Pérez',
      businessName: 'Barbería Centro',
      panelUrl: 'https://panel.example.com',
    });
    const booking = renderAppointmentConfirmedEmail({
      name: 'Ana Pérez',
      businessName: 'Barbería Centro',
      serviceName: 'Corte clásico',
      staffName: 'Luis',
      whenLabel: 'martes 22 de diciembre a las 16:00',
      agendaUrl: 'https://panel.example.com/panel/agenda',
    });

    expect(reset.html).toContain('Restablecer contraseña');
    expect(reset.html).toContain('vence en 1 hora');
    expect(reset.html).toContain('/brand/tresassist-logo.png');
    expect(change.html).toContain('Confirmar correo');
    expect(change.html).toContain('/confirm-email?token=abc');
    expect(change.html).toContain('/brand/tresassist-logo.png');
    expect(disconnected.html).toContain('Atención requerida');
    expect(disconnected.html).toContain('Barbería Centro');
    expect(disconnected.html).toContain('/brand/tresassist-logo.png');
    expect(booking.html).toContain('Corte clásico');
    expect(booking.html).toContain('/brand/tresassist-logo.png');
    expect(booking.html).toContain('Luis');
    expect(booking.html).toContain('martes 22 de diciembre a las 16:00');
    expect(booking.html).toContain('Ver agenda');
    expect(booking.html).toContain('https://panel.example.com/panel/agenda');
  });
});
