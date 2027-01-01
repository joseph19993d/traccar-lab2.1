import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Healthcheck y especificación Swagger / OpenAPI 3.0', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('responde OK en /api/v1/health', async () => {
    const res = await request(s.ctx.app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.stats.devicesCount).toBe(3);
  });

  it('expone /docs/openapi.json con todos los endpoints clave documentados', async () => {
    const res = await request(s.ctx.app).get('/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths).toHaveProperty('/api/v1/auth/login');
    expect(res.body.paths).toHaveProperty('/api/v1/devices/{id}/lock');
    expect(res.body.paths).toHaveProperty('/api/v1/devices/{id}/lock-schedules');
    expect(res.body.paths).toHaveProperty('/api/v1/devices/{id}/route/export');
    expect(res.body.paths).toHaveProperty('/api/v1/test/run-scheduler');
  });

  it('expone /docs/openapi.yaml en formato YAML', async () => {
    const res = await request(s.ctx.app).get('/docs/openapi.yaml');
    expect(res.status).toBe(200);
    expect(res.text).toContain('openapi: 3.0.3');
    expect(res.text).toContain('MotoTrack GPS');
  });
});
