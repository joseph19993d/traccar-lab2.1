import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Bloqueo programado por horario con seguridad de velocidad', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('permite crear y listar un horario de bloqueo programado', async () => {
    const res = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.lauraMotoId}/lock-schedules`)
      .set('Authorization', `Bearer ${s.lauraToken}`)
      .send({
        name: 'Bloqueo Madrugada',
        lockTime: '22:30',
        unlockTime: '06:00',
        daysOfWeek: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
        timezone: 'America/Bogota',
        safeMaxSpeedKmh: 10,
      });
    expect(res.status).toBe(201);
    expect(res.body.lockTime).toBe('22:30');
  });

  it('ejecuta pending_lock cuando llega la hora y la moto va rápido, y luego bloquea al frenar', async () => {
    // La moto 1 de Carlos tiene horario demo 23:00 -> 05:30 (America/Bogota = UTC-5)
    // y velocidad inicial de 28 km/h (> safeMaxSpeedKmh 10)
    // 2026-12-21T04:00:00Z == 2026-12-20 23:00 en America/Bogota
    const run = await request(s.ctx.app)
      .post('/api/v1/test/run-scheduler')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ simulatedIsoDate: '2026-12-21T04:00:00.000Z' });

    expect(run.status).toBe(200);
    expect(run.body.actions[0].action).toBe('pending_lock');

    // Confirmar que no repite la ejecución en el mismo día
    const rerun = await request(s.ctx.app)
      .post('/api/v1/test/run-scheduler')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ simulatedIsoDate: '2026-12-21T04:00:00.000Z' });
    expect(rerun.body.actionsCount).toBe(0);

    // Ahora la moto reduce velocidad a 5 km/h -> el bloqueo diferido debe ejecutarse solo
    const stopPos = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        deviceId: s.carlosMoto1Id,
        lat: 4.711,
        lng: -74.0721,
        speedKmh: 5,
        ignition: true,
      });
    expect(stopPos.status).toBe(201);
    expect(stopPos.body.device.engineLocked).toBe(true);
    expect(stopPos.body.device.pendingLock).toBe(false);
  });

  it('desbloquea automáticamente cuando llega la hora unlock_time', async () => {
    // Bloquear manualmente la moto 1 primero con forceImmediate
    await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto1Id}/lock`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ forceImmediate: true });

    // 2026-12-21T10:30:00Z == 2026-12-21 05:30 en America/Bogota
    const unlockRun = await request(s.ctx.app)
      .post('/api/v1/test/run-scheduler')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ simulatedIsoDate: '2026-12-21T10:30:00.000Z' });

    expect(unlockRun.status).toBe(200);
    expect(unlockRun.body.actions[0].action).toBe('unlocked');

    const dev = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.carlosMoto1Id}`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(dev.body.engineLocked).toBe(false);
  });
});
