import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('GET /brand', () => {
  it('serves the email logo as PNG', async () => {
    const app = createApp();
    const response = await request(app).get('/brand/tresassist-logo.png');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^image\/png/);
    expect(response.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect(response.body.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  });

  it('serves the isotipo PNG used as a compact mark', async () => {
    const app = createApp();
    const response = await request(app).get('/brand/tresassist-mark.png');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^image\/png/);
  });
});
