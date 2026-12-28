import { describe, expect, it } from 'vitest';
import { DEFAULT_PANEL_URL, envSchema } from '../src/config/env.js';

const productionBase = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:password@db:5432/wp_bot',
  JWT_SECRET: 'production-jwt-secret-at-least-32',
  WEBHOOK_SECRET: 'production-webhook-secret',
  EVOLUTION_API_URL: 'http://evolution:8080',
  EVOLUTION_API_KEY: 'evolution-key',
  OPERATOR_ACCESS_KEY: 'operator-access-key-at-least-32!',
  PANEL_ORIGIN: 'https://panel.example.com',
  BREVO_API_KEY: 'xkeysib-test-key',
  EMAIL_FROM: 'bot@example.com',
  BREVO_SENDER_NAME: 'WP Bot',
  PANEL_URL: 'https://panel.example.com',
};

function issuePaths(input: Record<string, string>): string[] {
  const result = envSchema.safeParse(input);
  if (result.success) {
    return [];
  }
  return result.error.issues.map((issue) => issue.path.join('.'));
}

describe('envSchema production', () => {
  it('accepts a complete production environment', () => {
    const result = envSchema.safeParse(productionBase);
    expect(result.success).toBe(true);
  });

  it('rejects production without Brevo, sender, or a public PANEL_URL', () => {
    const withoutBrevo = { ...productionBase };
    delete withoutBrevo.BREVO_API_KEY;
    expect(issuePaths(withoutBrevo)).toContain('BREVO_API_KEY');

    const withoutFrom = { ...productionBase };
    delete withoutFrom.EMAIL_FROM;
    expect(issuePaths(withoutFrom)).toContain('EMAIL_FROM');

    const withoutSenderName = { ...productionBase };
    delete withoutSenderName.BREVO_SENDER_NAME;
    expect(issuePaths(withoutSenderName)).toContain('BREVO_SENDER_NAME');

    const { PANEL_URL: _panelUrl, ...withoutPanelUrl } = productionBase;
    expect(issuePaths(withoutPanelUrl)).toContain('PANEL_URL');
    expect(issuePaths({ ...productionBase, PANEL_URL: DEFAULT_PANEL_URL })).toContain(
      'PANEL_URL',
    );
    expect(
      issuePaths({ ...productionBase, PANEL_URL: 'https://api.example.com' }),
    ).toContain('PANEL_URL');
  });

  it('requires Meta settings when the provider is meta', () => {
    const base = {
      NODE_ENV: 'development',
      DATABASE_URL: productionBase.DATABASE_URL,
      JWT_SECRET: productionBase.JWT_SECRET,
      WEBHOOK_SECRET: productionBase.WEBHOOK_SECRET,
      EVOLUTION_API_URL: productionBase.EVOLUTION_API_URL,
      EVOLUTION_API_KEY: productionBase.EVOLUTION_API_KEY,
      OPERATOR_ACCESS_KEY: productionBase.OPERATOR_ACCESS_KEY,
      WHATSAPP_PROVIDER: 'meta',
    };
    expect(issuePaths(base)).toEqual(
      expect.arrayContaining([
        'WHATSAPP_APP_ID',
        'WHATSAPP_APP_SECRET',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_BUSINESS_ID',
        'WHATSAPP_GRAPH_API_VERSION',
        'WHATSAPP_VERIFY_TOKEN',
      ]),
    );

    const result = envSchema.safeParse({
      ...base,
      WHATSAPP_APP_ID: '123',
      WHATSAPP_APP_SECRET: 'app-secret',
      WHATSAPP_ACCESS_TOKEN: 'access-token',
      WHATSAPP_PHONE_NUMBER_ID: '555',
      WHATSAPP_BUSINESS_ID: '777',
      WHATSAPP_GRAPH_API_VERSION: 'v25.0',
      WHATSAPP_VERIFY_TOKEN: 'verify-token-16chars',
    });
    expect(result.success).toBe(true);
  });

  it('allows development without email settings', () => {
    const result = envSchema.safeParse({
      NODE_ENV: 'development',
      DATABASE_URL: productionBase.DATABASE_URL,
      JWT_SECRET: productionBase.JWT_SECRET,
      WEBHOOK_SECRET: productionBase.WEBHOOK_SECRET,
      EVOLUTION_API_URL: productionBase.EVOLUTION_API_URL,
      EVOLUTION_API_KEY: productionBase.EVOLUTION_API_KEY,
      OPERATOR_ACCESS_KEY: productionBase.OPERATOR_ACCESS_KEY,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PANEL_URL).toBe(DEFAULT_PANEL_URL);
      expect(result.data.TRUST_PROXY).toBeUndefined();
    }
  });

  it('takes the transfer details all together or not at all', () => {
    const transfer = {
      BILLING_TRANSFER_BENEFICIARY: 'Titular',
      BILLING_TRANSFER_BANK: 'Banco',
      BILLING_TRANSFER_CLABE: '012345678901234567',
    };
    expect(issuePaths({ ...productionBase, ...transfer })).toEqual([]);
    expect(
      issuePaths({
        ...productionBase,
        BILLING_TRANSFER_BENEFICIARY: '',
        BILLING_TRANSFER_BANK: '',
        BILLING_TRANSFER_CLABE: '',
      }),
    ).toEqual([]);
    expect(
      issuePaths({ ...productionBase, BILLING_TRANSFER_BANK: 'Banco' }),
    ).toContain('BILLING_TRANSFER_CLABE');
    expect(
      issuePaths({ ...productionBase, ...transfer, BILLING_TRANSFER_CLABE: '123' }),
    ).toContain('BILLING_TRANSFER_CLABE');
  });
});
