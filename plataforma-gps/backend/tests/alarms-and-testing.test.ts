import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Alarmas, notificaciones y endpoints de prueba', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('dispara alarmas automáticas de velocidad, batería baja y salida de geocerca', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        deviceId: s.carlosMoto1Id,
        lat: 5.1, // Muy lejos de geocerca en Bogotá
        lng: -74.5,
        speedKmh: 120, // Supera límite 80 km/h
        battery: 12, // Debajo de umbral 20%
        ignition: true,
      });

    expect(res.status).toBe(201);
    const types = (res.body.alarmsTriggered as Array<{ type: string }>).map((a) => a.type);
    expect(types).toContain('overspeed');
    expect(types).toContain('geofence_exit');
    expect(types).toContain('low_battery');
  });

  it('detecta movimiento no autorizado cuando la moto está bloqueada', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        deviceId: s.carlosMoto2Id, // Moto 2 arranca bloqueada
        lat: 4.693,
        lng: -74.111,
        speedKmh: 25,
        ignition: true,
      });

    expect(res.status).toBe(201);
    const types = (res.body.alarmsTriggered as Array<{ type: string }>).map((a) => a.type);
    expect(types).toContain('unauthorized_movement');
  });

  it('permite disparar alarma SOS manual y marcar notificaciones como leídas', async () => {
    const sos = await request(s.ctx.app)
      .post('/api/v1/test/trigger-alarm')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, type: 'sos' });
    expect(sos.status).toBe(201);
    expect(sos.body.notification.severity).toBe('critical');

    const readOne = await request(s.ctx.app)
      .patch(`/api/v1/notifications/${sos.body.notification.id}/read`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(readOne.status).toBe(200);
    expect(readOne.body.isRead).toBe(true);

    const readAll = await request(s.ctx.app)
      .post('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(readAll.status).toBe(200);

    const unread = await request(s.ctx.app)
      .get('/api/v1/notifications?unread=true')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(unread.body).toHaveLength(0);
  });
});
