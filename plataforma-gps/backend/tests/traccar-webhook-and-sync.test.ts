import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { TestSession, setupTestSession } from './helpers';

describe('Webhook en vivo y sincronización Traccar (VL03, WanWay, GL06)', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('procesa payload oficial forward.json de Traccar, convierte nudos a km/h, auto-vincula IMEI y dispara alarma SOS', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/webhooks/traccar')
      .send({
        device: {
          id: 777,
          uniqueId: '356938035643809', // Yamaha MT-03 de Carlos
          name: 'Concox VL03 Moto',
          status: 'online',
        },
        position: {
          deviceId: 777,
          latitude: 4.6555,
          longitude: -74.0588,
          altitude: 2600,
          speed: 20, // nudos -> 37 km/h
          course: 90,
          fixTime: new Date().toISOString(),
          attributes: {
            ignition: true,
            batteryLevel: 88,
            alarm: 'sos',
          },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.processed).toBe(true);
    expect(res.body.autoLinked).toBe(true);
    expect(res.body.ingested).toBe(true);
    expect(res.body.alarmTriggered).toBe(true);

    const devRes = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}`)
      .set('Authorization', `Bearer ${s.carlosToken}`);

    expect(devRes.status).toBe(200);
    expect(devRes.body.traccarDeviceId).toBe(777);
    expect(devRes.body.lastPosition.speedKmh).toBe(37);
    expect(devRes.body.lastPosition.battery).toBe(88);

    const notifsRes = await request(s.ctx.app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(notifsRes.body.some((n: { type: string }) => n.type === 'sos')).toBe(true);
  });

  it('procesa payload JSON plano por uniqueId (IMEI)', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/webhooks/traccar')
      .send({
        uniqueId: '356938035643820', // Suzuki Gixxer 250 de Laura
        lat: 6.225,
        lng: -75.57,
        speedKmh: 45,
        battery: 92,
        ignition: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.processed).toBe(true);
    expect(res.body.ingested).toBe(true);

    const devRes = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.lauraMotoId}`)
      .set('Authorization', `Bearer ${s.lauraToken}`);
    expect(devRes.body.lastPosition.speedKmh).toBe(45);
    expect(devRes.body.lastPosition.lat).toBe(6.225);
  });

  it('valida TRACCAR_WEBHOOK_SECRET cuando está configurado', async () => {
    const protectedCtx = await createApp({ dbPath: ':memory:', webhookSecret: 'MiClaveSecretaGPS' });
    try {
      const noSecret = await request(protectedCtx.app)
        .post('/api/v1/webhooks/traccar')
        .send({ uniqueId: '356938035643820', lat: 6.22, lng: -75.57, speedKmh: 10 });
      expect(noSecret.status).toBe(401);

      const wrongSecret = await request(protectedCtx.app)
        .post('/api/v1/webhooks/traccar')
        .set('X-Webhook-Secret', 'incorrecta')
        .send({ uniqueId: '356938035643820', lat: 6.22, lng: -75.57, speedKmh: 10 });
      expect(wrongSecret.status).toBe(401);

      const okSecret = await request(protectedCtx.app)
        .post('/api/v1/webhooks/traccar')
        .set('X-Webhook-Secret', 'MiClaveSecretaGPS')
        .send({ uniqueId: '356938035643820', lat: 6.22, lng: -75.57, speedKmh: 10 });
      expect(okSecret.status).toBe(200);
      expect(okSecret.body.processed).toBe(true);
    } finally {
      await protectedCtx.db.close();
    }
  });

  it('responde 202 ignored cuando llega un IMEI no registrado en MotoTrack', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/webhooks/traccar')
      .send({
        uniqueId: '999999999999999',
        lat: 4.65,
        lng: -74.08,
        speedKmh: 0,
      });

    expect(res.status).toBe(202);
    expect(res.body.ignored).toBe(true);
    expect(res.body.processed).toBe(false);
  });

  it('restringe POST /api/v1/admin/traccar/sync solo a administradores y omite en modo simulator', async () => {
    const clientRes = await request(s.ctx.app)
      .post('/api/v1/admin/traccar/sync')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(clientRes.status).toBe(403);

    const adminRes = await request(s.ctx.app)
      .post('/api/v1/admin/traccar/sync')
      .set('Authorization', `Bearer ${s.adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.skipped).toBe(true);
    expect(adminRes.body.reason).toContain('simulator');
  });
});
