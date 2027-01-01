import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mapTraccarAlarm } from '../src/services/traccarSyncService';
import { TestSession, setupTestSession } from './helpers';

describe('Alertas ampliadas (12 tipos), nombres personalizados y creación masiva', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('permite crear alertas con nombre personalizado en varios dispositivos propios (bulk)', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/alarms/bulk')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        deviceIds: [s.carlosMoto1Id, s.carlosMoto2Id],
        name: 'Entrada a Cartagena',
        type: 'geofence_enter',
        thresholdValue: 1500,
        enabled: true,
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('Entrada a Cartagena');
    expect(res.body[0].type).toBe('geofence_enter');

    const listRes = await request(s.ctx.app)
      .get('/api/v1/alarms')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.some((a: { name: string }) => a.name === 'Entrada a Cartagena')).toBe(true);
  });

  it('bloquea con 403 si un cliente intenta crear una alerta sobre la moto de otro cliente', async () => {
    const res = await request(s.ctx.app)
      .post('/api/v1/alarms/bulk')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({
        deviceIds: [s.carlosMoto1Id, s.lauraMotoId],
        name: 'Alerta indebida',
        type: 'ignition_off',
      });

    expect(res.status).toBe(403);
  });

  it('dispara automáticamente ignition_off y movement_start al simular cambio de estado', async () => {
    // 1. Poner moto encendida y detenida
    await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, lat: 4.6768, lng: -74.0545, speedKmh: 0, ignition: true });

    // 2. Apagar ignición -> dispara ignition_off
    const offRes = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, lat: 4.6768, lng: -74.0545, speedKmh: 0, ignition: false });
    expect(offRes.status).toBe(201);
    expect(offRes.body.alarmsTriggered.some((a: { type: string }) => a.type === 'ignition_off')).toBe(true);

    // 3. Crear regla movement_start y arrancar
    await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto1Id}/alarms`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ name: 'Arranque no esperado', type: 'movement_start', thresholdValue: 5 });

    const moveRes = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, lat: 4.6772, lng: -74.0549, speedKmh: 18, ignition: true });
    expect(moveRes.body.alarmsTriggered.some((a: { type: string }) => a.type === 'movement_start')).toBe(true);
  });

  it('dispara geofence_enter cuando la moto vuelve a entrar a su zona segura', async () => {
    // Salir de geocerca (radio 7000 m desde 4.6768, -74.0545)
    await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, lat: 4.9, lng: -74.0545, speedKmh: 30, ignition: true });

    // Entrar nuevamente
    const enterRes = await request(s.ctx.app)
      .post('/api/v1/test/simulate-position')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ deviceId: s.carlosMoto1Id, lat: 4.6768, lng: -74.0545, speedKmh: 25, ignition: true });
    expect(enterRes.body.alarmsTriggered.some((a: { type: string }) => a.type === 'geofence_enter')).toBe(true);
  });

  it('mapea correctamente eventos Traccar adicionales (ignitionOff, geofenceEnter, deviceOffline)', () => {
    expect(mapTraccarAlarm('ignitionOff')).toBe('ignition_off');
    expect(mapTraccarAlarm('geofenceEnter')).toBe('geofence_enter');
    expect(mapTraccarAlarm('deviceOffline')).toBe('offline');
    expect(mapTraccarAlarm('deviceMoving')).toBe('movement_start');
  });
});
