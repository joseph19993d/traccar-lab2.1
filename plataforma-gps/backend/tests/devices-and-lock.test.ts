import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Dispositivos, ubicación y bloqueo/desbloqueo remoto', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('permite a un cliente crear, editar nombre/placa/geocerca y consultar ubicación de su moto', async () => {
    const created = await request(s.ctx.app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        uniqueId: '860000000000111',
        name: 'Bajaj Pulsar NS200',
        plate: 'PUL-20A',
        initialLat: 4.65,
        initialLng: -74.08,
      });
    expect(created.status).toBe(201);

    const updated = await request(s.ctx.app)
      .put(`/api/v1/devices/${created.body.id}`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        name: 'Pulsar NS200 Trabajo',
        speedLimitKmh: 65,
        geofence: { lat: 4.65, lng: -74.08, radiusMeters: 1500 },
      });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('Pulsar NS200 Trabajo');
    expect(updated.body.geofence.radiusMeters).toBe(1500);

    const loc = await request(s.ctx.app)
      .get(`/api/v1/devices/${created.body.id}/location`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(loc.status).toBe(200);
    expect(loc.body.lat).toBe(4.65);
  });

  it('bloquea y desbloquea motor registrando el historial en command_logs', async () => {
    // Moto 2 está detenida (0 km/h), desbloqueamos primero y luego bloqueamos
    const unlock = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto2Id}/unlock`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(unlock.status).toBe(200);
    expect(unlock.body.device.engineLocked).toBe(false);

    const lock = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto2Id}/lock`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(lock.status).toBe(200);
    expect(lock.body.device.engineLocked).toBe(true);

    const logs = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto2Id}/commands`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(logs.status).toBe(200);
    expect(logs.body.length).toBeGreaterThanOrEqual(2);
  });

  it('pone el bloqueo manual en espera (202) si la moto va rápido sin forceImmediate', async () => {
    const res = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto1Id}/lock`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ forceImmediate: false });
    expect(res.status).toBe(202);
    expect(res.body.status).toBe('pending_stop');
    expect(res.body.device.pendingLock).toBe(true);
  });
});
