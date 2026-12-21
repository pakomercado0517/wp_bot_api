export type RenderedEmail = {
  html: string;
  text: string;
};

export type ActionEmailInput = {
  name: string;
  actionUrl: string;
};

export type WhatsappDisconnectedTemplateInput = {
  name: string;
  businessName: string;
  panelUrl: string;
};

export type AppointmentConfirmedTemplateInput = {
  name: string;
  businessName: string;
  serviceName: string;
  staffName: string;
  whenLabel: string;
  agendaUrl: string;
};

const FONT_BODY = "'Commissioner', 'Segoe UI', Arial, sans-serif";
const FONT_HEADLINE = "'Red Hat Display', 'Segoe UI', Arial, sans-serif";

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderActionBlock(
  buttonLabel: string,
  actionUrl: string,
  fallbackMargin = '0 0 20px 0',
): string {
  const safeUrl = escapeHtml(actionUrl);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 20px 0;">
                <tr>
                  <td align="center" style="border-radius: 8px; background-color: #00452A;">
                    <a href="${safeUrl}" target="_blank" class="email-btn"
                       style="display: inline-block; padding: 12px 24px; font-family: ${FONT_BODY}; font-size: 14px; font-weight: 600; line-height: 20px; color: #FFFFFF; text-decoration: none; border-radius: 8px; background-color: #00452A;">
                      ${buttonLabel}
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: ${fallbackMargin}; font-family: ${FONT_BODY}; font-size: 13px; line-height: 18px; color: #404942;">
                Si el botón no abre, copia y pega este enlace en tu navegador:<br>
                <a href="${safeUrl}" target="_blank" style="color: #00452A; word-break: break-all; text-decoration: underline;">${safeUrl}</a>
              </p>`;
}

function renderNote(note: string): string {
  return `<p style="margin: 0; font-family: ${FONT_BODY}; font-size: 13px; line-height: 18px; color: #404942;">
                ${note}
              </p>`;
}

function renderLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="es-MX">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)} — WP Bot Panel</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Commissioner:wght@400;600&family=Red+Hat+Display:wght@600;700&display=swap');
    @media only screen and (max-width: 480px) {
      .email-outer { padding: 16px 12px !important; }
      .email-pad { padding: 24px 20px !important; }
      .email-btn { display: block !important; width: 100% !important; text-align: center !important; box-sizing: border-box !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAF5; color: #191C1A; font-family: ${FONT_BODY}; -webkit-font-smoothing: antialiased;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #F8FAF5; width: 100%;">
    <tr>
      <td align="center" class="email-outer" style="padding: 32px 20px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width: 600px; width: 100%; background-color: #FFFFFF; border: 1px solid #BFC9C0; border-radius: 12px; border-collapse: separate;">

          <tr>
            <td class="email-pad" style="padding: 24px 32px; border-bottom: 1px solid #E1E3DE;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="width: 32px; height: 32px; background-color: #00452A; border-radius: 8px; text-align: center;">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style="display: inline-block; vertical-align: middle;" xmlns="http://www.w3.org/2000/svg">
                      <path d="M20 2H4C2.9 2 2 2.9 2 4V22L6 18H20C21.1 18 22 17.1 22 16V4C22 2.9 21.1 2 20 2ZM20 16H5.17L4 17.17V4H20V16Z" fill="#FFFFFF"/>
                    </svg>
                  </td>
                  <td valign="middle" style="padding-left: 10px;">
                    <span style="font-family: ${FONT_HEADLINE}; font-size: 16px; font-weight: 700; line-height: 22px; color: #191C1A;">WP Bot Panel</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td class="email-pad" style="padding: 32px;">
              ${bodyHtml}
            </td>
          </tr>

          <tr>
            <td class="email-pad" style="padding: 20px 32px; background-color: #F2F4EF; border-top: 1px solid #E1E3DE; border-radius: 0 0 12px 12px;">
              <p style="margin: 0 0 4px 0; font-family: ${FONT_BODY}; font-size: 12px; font-weight: 600; line-height: 16px; color: #191C1A;">
                WP Bot Panel
              </p>
              <p style="margin: 0; font-family: ${FONT_BODY}; font-size: 12px; line-height: 16px; color: #404942;">
                Correo automático del panel de atención por WhatsApp.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderHeading(title: string): string {
  return `<h1 style="margin: 0 0 16px 0; font-family: ${FONT_HEADLINE}; font-size: 22px; font-weight: 600; line-height: 28px; color: #191C1A;">
                ${title}
              </h1>`;
}

function renderGreeting(name: string): string {
  return `<p style="margin: 0 0 12px 0; font-family: ${FONT_BODY}; font-size: 15px; line-height: 22px; color: #191C1A;">
                Hola ${escapeHtml(name)},
              </p>`;
}

function renderLead(html: string, marginBottom = '24px'): string {
  return `<p style="margin: 0 0 ${marginBottom} 0; font-family: ${FONT_BODY}; font-size: 15px; line-height: 22px; color: #404942;">
                ${html}
              </p>`;
}

export function renderVerificationEmail(input: ActionEmailInput): RenderedEmail {
  const title = 'Verifica tu correo electrónico';
  const html = renderLayout(
    title,
    `${renderHeading(title)}
              ${renderGreeting(input.name)}
              ${renderLead('Confirma este correo para activar el acceso a WP Bot Panel.')}
              ${renderActionBlock('Verificar correo', input.actionUrl)}
              ${renderNote('El enlace vence en 24 horas. Si no creaste esta cuenta, ignora el mensaje.')}`,
  );

  return {
    html,
    text: [
      `Hola ${input.name},`,
      '',
      'Confirma este correo para activar el acceso a WP Bot Panel.',
      '',
      `Verificar correo: ${input.actionUrl}`,
      '',
      'El enlace vence en 24 horas. Si no creaste esta cuenta, ignora el mensaje.',
    ].join('\n'),
  };
}

export function renderPasswordResetEmail(input: ActionEmailInput): RenderedEmail {
  const title = 'Recupera tu contraseña';
  const html = renderLayout(
    title,
    `${renderHeading(title)}
              ${renderGreeting(input.name)}
              ${renderLead('Recibimos un pedido para restablecer la contraseña de tu cuenta.')}
              ${renderActionBlock('Restablecer contraseña', input.actionUrl)}
              ${renderNote('El enlace vence en 1 hora. Si no pediste este cambio, ignora el mensaje.')}`,
  );

  return {
    html,
    text: [
      `Hola ${input.name},`,
      '',
      'Recibimos un pedido para restablecer la contraseña de tu cuenta.',
      '',
      `Restablecer contraseña: ${input.actionUrl}`,
      '',
      'El enlace vence en 1 hora. Si no pediste este cambio, ignora el mensaje.',
    ].join('\n'),
  };
}

export function renderEmailChangeEmail(input: ActionEmailInput): RenderedEmail {
  const title = 'Confirma tu nuevo correo';
  const html = renderLayout(
    title,
    `${renderHeading(title)}
              ${renderGreeting(input.name)}
              ${renderLead('Confirma este correo para usarlo al iniciar sesión. El correo actual sigue activo hasta que abras el enlace.')}
              ${renderActionBlock('Confirmar correo', input.actionUrl)}
              ${renderNote('El enlace vence en 24 horas. Si no pediste este cambio, ignora el mensaje.')}`,
  );

  return {
    html,
    text: [
      `Hola ${input.name},`,
      '',
      'Confirma este correo para usarlo al iniciar sesión. El correo actual sigue activo hasta que abras el enlace.',
      '',
      `Confirmar correo: ${input.actionUrl}`,
      '',
      'El enlace vence en 24 horas. Si no pediste este cambio, ignora el mensaje.',
    ].join('\n'),
  };
}

export function renderWhatsappDisconnectedEmail(
  input: WhatsappDisconnectedTemplateInput,
): RenderedEmail {
  const title = 'WhatsApp se desconectó';
  const businessName = escapeHtml(input.businessName);
  const html = renderLayout(
    title,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 16px 0;">
                <tr>
                  <td style="padding: 4px 10px; border-radius: 9999px; background-color: #FFDAD6; color: #93000A; font-family: ${FONT_BODY}; font-size: 12px; font-weight: 600; line-height: 16px;">
                    Atención requerida
                  </td>
                </tr>
              </table>
              ${renderHeading(title)}
              ${renderGreeting(input.name)}
              ${renderLead(`WhatsApp de <strong style="color: #191C1A;">${businessName}</strong> se desconectó. El bot deja de responder hasta que lo vuelvas a conectar.`)}
              ${renderActionBlock('Abrir el panel', input.panelUrl)}
              ${renderNote('Entra al panel y reconecta WhatsApp.')}`,
  );

  return {
    html,
    text: [
      `Hola ${input.name},`,
      '',
      `WhatsApp de ${input.businessName} se desconectó. El bot deja de responder hasta que lo vuelvas a conectar.`,
      '',
      `Abrir el panel: ${input.panelUrl}`,
      '',
      'Entra al panel y reconecta WhatsApp.',
    ].join('\n'),
  };
}

export function renderAppointmentConfirmedEmail(
  input: AppointmentConfirmedTemplateInput,
): RenderedEmail {
  const title = 'Nueva reservación';
  const businessName = escapeHtml(input.businessName);
  const serviceName = escapeHtml(input.serviceName);
  const staffName = escapeHtml(input.staffName);
  const whenLabel = escapeHtml(input.whenLabel);
  const html = renderLayout(
    title,
    `${renderHeading(title)}
              ${renderGreeting(input.name)}
              ${renderLead(`Hay una nueva reservación en <strong style="color: #191C1A;">${businessName}</strong>.`, '20px')}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin: 0 0 24px 0; background-color: #F2F4EF; border: 1px solid #BFC9C0; border-radius: 8px; border-collapse: separate;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                      <tr>
                        <td style="padding: 0 0 8px 0; width: 96px; font-family: ${FONT_BODY}; font-size: 13px; font-weight: 600; line-height: 18px; color: #404942; vertical-align: top;">
                          Servicio
                        </td>
                        <td style="padding: 0 0 8px 0; font-family: ${FONT_BODY}; font-size: 14px; font-weight: 600; line-height: 20px; color: #191C1A; vertical-align: top;">
                          ${serviceName}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 0 0 8px 0; width: 96px; font-family: ${FONT_BODY}; font-size: 13px; font-weight: 600; line-height: 18px; color: #404942; vertical-align: top;">
                          Con
                        </td>
                        <td style="padding: 0 0 8px 0; font-family: ${FONT_BODY}; font-size: 14px; line-height: 20px; color: #191C1A; vertical-align: top;">
                          ${staffName}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 0; width: 96px; font-family: ${FONT_BODY}; font-size: 13px; font-weight: 600; line-height: 18px; color: #404942; vertical-align: top;">
                          Cuándo
                        </td>
                        <td style="padding: 0; font-family: ${FONT_BODY}; font-size: 14px; line-height: 20px; color: #191C1A; vertical-align: top;">
                          ${whenLabel}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              ${renderActionBlock('Ver agenda', input.agendaUrl, '0')}`,
  );

  return {
    html,
    text: [
      `Hola ${input.name},`,
      '',
      `Hay una nueva reservación en ${input.businessName}.`,
      '',
      `Servicio: ${input.serviceName}`,
      `Con: ${input.staffName}`,
      `Cuándo: ${input.whenLabel}`,
      '',
      `Ver agenda: ${input.agendaUrl}`,
    ].join('\n'),
  };
}
