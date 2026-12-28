import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../src/middleware/error-handler.js';
import { createOperatorKeyRateLimit } from '../src/middleware/operator-key-rate-limit.js';
import { requireOperatorKey } from '../src/middleware/require-operator-key.js';

const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';
const FAILED_KEY_LIMIT = 20;

function createLimitedApp() {
  const app = express();
  app.use(createOperatorKeyRateLimit({ enabled: true }));
  app.use(requireOperatorKey);
  app.get('/ok', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.get('/invalid', (_req, res) => {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR' } });
  });
  app.get('/missing', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND' } });
  });
  app.use(errorHandler);
  return app;
}

describe('operator key rate limit', () => {
  it('allows 20 failed keys and blocks the next attempt', async () => {
    const app = createLimitedApp();

    for (let attempt = 0; attempt < FAILED_KEY_LIMIT; attempt += 1) {
      const response = await request(app)
        .get('/ok')
        .set('X-Operator-Key', 'clave-incorrecta-de-operador-32');

      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({
        error: { code: 'OPERATOR_UNAUTHORIZED' },
      });
    }

    const blocked = await request(app)
      .get('/ok')
      .set('X-Operator-Key', 'clave-incorrecta-de-operador-32');

    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({
      error: { code: 'RATE_LIMITED' },
    });
  });

  it('does not count successful requests toward the failure limit', async () => {
    const app = createLimitedApp();

    for (let attempt = 0; attempt < FAILED_KEY_LIMIT + 5; attempt += 1) {
      const response = await request(app)
        .get('/ok')
        .set('X-Operator-Key', OPERATOR_KEY);

      expect(response.status).toBe(200);
    }

    const failed = await request(app)
      .get('/ok')
      .set('X-Operator-Key', 'clave-incorrecta-de-operador-32');

    expect(failed.status).toBe(401);
    expect(failed.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('does not count 400 or 404 responses when the key is valid', async () => {
    const app = createLimitedApp();

    for (let attempt = 0; attempt < FAILED_KEY_LIMIT; attempt += 1) {
      const invalid = await request(app)
        .get('/invalid')
        .set('X-Operator-Key', OPERATOR_KEY);
      const missing = await request(app)
        .get('/missing')
        .set('X-Operator-Key', OPERATOR_KEY);

      expect(invalid.status).toBe(400);
      expect(missing.status).toBe(404);
    }

    const failed = await request(app)
      .get('/ok')
      .set('X-Operator-Key', 'clave-incorrecta-de-operador-32');

    expect(failed.status).toBe(401);
    expect(failed.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });
});
