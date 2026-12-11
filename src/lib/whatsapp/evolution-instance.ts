import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error-handler.js';
import { logger } from '../logger.js';
import type { WhatsappConnectionState } from '../../types/whatsapp.js';

const WEBHOOK_EVENTS = ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'] as const;

type EvolutionResult = {
  status: number;
  payload: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) {
    return undefined;
  }
  return value;
}

export function asQrDataUrl(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  if (value.startsWith('data:image/')) {
    return value;
  }
  return `data:image/png;base64,${value}`;
}

export function extractQr(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }

  const direct = readString(payload.base64);
  if (direct !== undefined) {
    return asQrDataUrl(direct);
  }

  const qrcode = payload.qrcode;
  if (typeof qrcode === 'string') {
    return asQrDataUrl(qrcode);
  }
  if (isRecord(qrcode)) {
    return asQrDataUrl(readString(qrcode.base64));
  }

  return null;
}

export function readConnectionState(payload: unknown): WhatsappConnectionState {
  if (!isRecord(payload)) {
    return 'close';
  }

  const instance = payload.instance;
  const raw = isRecord(instance)
    ? readString(instance.state) ?? readString(instance.status)
    : readString(payload.state);

  if (raw === 'open' || raw === 'connecting' || raw === 'close') {
    return raw;
  }
  return 'close';
}

export function evolutionWebhookUrl(publicUrl: string | undefined, secret: string): string {
  if (publicUrl === undefined) {
    throw new AppError(
      'Falta la URL pública del API para el webhook de Evolution',
      503,
      'API_PUBLIC_URL_REQUIRED',
    );
  }

  const base = publicUrl.replace(/\/$/, '');
  return `${base}/webhooks/evolution/${secret}`;
}

function webhookBody(webhookUrl: string): { webhook: Record<string, unknown> } {
  return {
    webhook: {
      enabled: true,
      url: webhookUrl,
      byEvents: false,
      base64: false,
      events: WEBHOOK_EVENTS,
    },
  };
}

async function evolutionRequest(
  path: string,
  init?: { method?: 'GET' | 'POST'; body?: unknown },
): Promise<EvolutionResult> {
  const url = `${env.EVOLUTION_API_URL}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: init?.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.EVOLUTION_API_KEY,
      },
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch (err) {
    logger.error({ err }, 'Fallo de red al contactar Evolution');
    throw new AppError(
      'No se pudo contactar Evolution',
      502,
      'EVOLUTION_CONNECT_FAILED',
    );
  }

  const text = await response.text();
  if (text.length === 0) {
    return { status: response.status, payload: null };
  }

  try {
    return { status: response.status, payload: JSON.parse(text) as unknown };
  } catch {
    return { status: response.status, payload: null };
  }
}

function assertOk(result: EvolutionResult, instanceName: string): void {
  if (result.status >= 200 && result.status < 300) {
    if (isRecord(result.payload) && result.payload.error === true) {
      logger.error({ status: result.status, instanceName }, 'Evolution rechazó la conexión');
      throw new AppError(
        'Evolution rechazó la conexión',
        502,
        'EVOLUTION_CONNECT_FAILED',
      );
    }
    return;
  }

  logger.error({ status: result.status, instanceName }, 'Evolution rechazó la conexión');
  throw new AppError(
    'Evolution rechazó la conexión',
    502,
    'EVOLUTION_CONNECT_FAILED',
  );
}

export async function evolutionInstanceExists(instanceName: string): Promise<boolean> {
  const result = await evolutionRequest(
    `/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
  );

  if (result.status === 404) {
    return false;
  }
  if (Array.isArray(result.payload) && result.payload.length === 0) {
    return false;
  }

  assertOk(result, instanceName);
  return true;
}

export async function createEvolutionInstance(
  instanceName: string,
  webhookUrl: string,
): Promise<string | null> {
  const result = await evolutionRequest('/instance/create', {
    method: 'POST',
    body: {
      instanceName,
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      ...webhookBody(webhookUrl),
    },
  });
  assertOk(result, instanceName);
  return extractQr(result.payload);
}

export async function setEvolutionWebhook(
  instanceName: string,
  webhookUrl: string,
): Promise<void> {
  const result = await evolutionRequest(
    `/webhook/set/${encodeURIComponent(instanceName)}`,
    {
      method: 'POST',
      body: webhookBody(webhookUrl),
    },
  );
  assertOk(result, instanceName);
}

export async function getEvolutionConnectionState(
  instanceName: string,
): Promise<WhatsappConnectionState> {
  const result = await evolutionRequest(
    `/instance/connectionState/${encodeURIComponent(instanceName)}`,
  );
  assertOk(result, instanceName);
  return readConnectionState(result.payload);
}

export async function connectEvolutionInstance(instanceName: string): Promise<string | null> {
  const result = await evolutionRequest(
    `/instance/connect/${encodeURIComponent(instanceName)}`,
  );
  assertOk(result, instanceName);
  return extractQr(result.payload);
}
