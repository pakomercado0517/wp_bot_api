import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../src/middleware/error-handler.js';
import { requireOperatorKey } from '../src/middleware/require-operator-key.js';

const OPERATOR_KEY = process.env.OPERATOR_ACCESS_KEY ?? '';

function createKeyApp() {
  const app = express();
  app.post('/register', requireOperatorKey, (_req, res) => {
    res.status(201).json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('requireOperatorKey', () => {
  const app = createKeyApp();

  it('rejects a missing key', async () => {
    const response = await request(app).post('/register');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('rejects a key that does not match', async () => {
    const response = await request(app)
      .post('/register')
      .set('X-Operator-Key', 'otra-clave-que-no-es-la-de-operador');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('rejects a key with a different length', async () => {
    const response = await request(app)
      .post('/register')
      .set('X-Operator-Key', 'corta');

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({
      error: { code: 'OPERATOR_UNAUTHORIZED' },
    });
  });

  it('accepts the operator key', async () => {
    const response = await request(app)
      .post('/register')
      .set('X-Operator-Key', OPERATOR_KEY);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ ok: true });
  });
});
