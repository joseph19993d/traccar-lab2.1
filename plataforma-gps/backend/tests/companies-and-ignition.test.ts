import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Multi-Empresa, cupos de vehículos y encendido/bloqueo remoto de moto', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('bloquea con 403 el acceso a empresas para clientes normales', async () => {
    const res = await request(s.ctx.app)
      .get('/api/v1/admin/companies')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(403);
  });

  it('lista las 2 empresas demo con su conteo de vehículos y dueños', async () => {
    const res = await request(s.ctx.app)
      .get('/api/v1/admin/companies')
      .set('Authorization', `Bearer ${s.adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const rapid = res.body.find((c: { name: string }) => c.name.includes('Domicilios'));
    expect(rapid.vehicleCount).toBe(2);
    expect(rapid.userCount).toBe(1);
  });

  it('valida el cupo maxVehicles de una empresa al registrar vehículos', async () => {
    const companyRes = await request(s.ctx.app)
      .post('/api/v1/admin/companies')
      .set('Authorization', `Bearer ${s.adminToken}`)
      .send({ name: 'Flota Mini Test', taxId: '900.111.222-3', maxVehicles: 1 });
    expect(companyRes.status).toBe(201);

    const first = await request(s.ctx.app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${s.adminToken}`)
      .send({
        companyId: companyRes.body.id,
        uniqueId: '860099900000001',
        name: 'Moto Cupo 1',
      });
    expect(first.status).toBe(201);

    const second = await request(s.ctx.app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${s.adminToken}`)
      .send({
        companyId: companyRes.body.id,
        uniqueId: '860099900000002',
        name: 'Moto Cupo Excedido',
      });
    expect(second.status).toBe(409);
  });

  it('permite encender y apagar remotamente las motos propias y bloquea motos ajenas', async () => {
    const startOwn = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto2Id}/ignition`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ action: 'start' });
    expect(startOwn.status).toBe(200);
    expect(startOwn.body.device.engineLocked).toBe(false);
    expect(startOwn.body.device.lastPosition.ignition).toBe(true);

    const stopOwn = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto2Id}/ignition`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ action: 'stop' });
    expect(stopOwn.status).toBe(200);
    expect(stopOwn.body.device.engineLocked).toBe(true);
    expect(stopOwn.body.device.lastPosition.ignition).toBe(false);

    const startOther = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.lauraMotoId}/ignition`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ action: 'start' });
    expect(startOther.status).toBe(403);
  });

  it('pone en espera el apagado (202) si la moto está en movimiento sin forceImmediate', async () => {
    const res = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.carlosMoto1Id}/ignition`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ action: 'stop', forceImmediate: false });
    expect(res.status).toBe(202);
    expect(res.body.status).toBe('pending_stop');
    expect(res.body.device.pendingLock).toBe(true);
  });
});
