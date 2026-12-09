import { describe, expect, it } from 'vitest';
import { AppError } from '../src/middleware/error-handler.js';
import {
  asQrDataUrl,
  evolutionWebhookUrl,
  extractQr,
  readConnectionState,
} from '../src/lib/whatsapp/evolution-instance.js';

describe('Evolution QR payload', () => {
  it('keeps a data URL and prefixes raw base64', () => {
    expect(asQrDataUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
    expect(asQrDataUrl('abc')).toBe('data:image/png;base64,abc');
    expect(asQrDataUrl(undefined)).toBeNull();
  });

  it('reads the QR from the connect and create shapes', () => {
    expect(extractQr({ base64: 'abc' })).toBe('data:image/png;base64,abc');
    expect(extractQr({ qrcode: { base64: 'data:image/png;base64,xyz' } })).toBe(
      'data:image/png;base64,xyz',
    );
    expect(extractQr({ instance: { state: 'open' } })).toBeNull();
  });

  it('reads the connection state', () => {
    expect(readConnectionState({ instance: { state: 'open' } })).toBe('open');
    expect(readConnectionState({ instance: { state: 'connecting' } })).toBe('connecting');
    expect(readConnectionState({ instance: { state: 'missing' } })).toBe('close');
  });

  it('builds the webhook URL and rejects a missing public origin', () => {
    expect(evolutionWebhookUrl('http://api.test/', 'secret')).toBe(
      'http://api.test/webhooks/evolution/secret',
    );

    expect(() => evolutionWebhookUrl(undefined, 'secret')).toThrow(AppError);
    try {
      evolutionWebhookUrl(undefined, 'secret');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe('API_PUBLIC_URL_REQUIRED');
    }
  });
});
