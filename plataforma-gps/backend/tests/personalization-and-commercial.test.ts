import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppContext, createApp } from '../src/app';

const SAMPLE_TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('Personalización visual, avatares, suscripciones y auditoría', () => {
  let ctx: AppContext;
  let adminToken: string;
  let clientToken: string;
  let carlosDeviceId: number;

  beforeEach(async () => {
    ctx = await createApp({ dbPath: ':memory:', skipSeed: false });

    const adminLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@mototrack.gps', password: 'Admin1234!' });
    adminToken = adminLogin.body.accessToken;

    const clientLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'carlos@cliente.gps', password: 'Cliente1234!' });
    clientToken = clientLogin.body.accessToken;

    const devs = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${clientToken}`);
    carlosDeviceId = devs.body[0].id;
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('permite guardar y quitar el avatar comprimido del usuario', async () => {
    const saveRes = await request(ctx.app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ avatarData: SAMPLE_TINY_PNG });

    expect(saveRes.status).toBe(200);
    expect(saveRes.body.avatarData).toBe(SAMPLE_TINY_PNG);

    const clearRes = await request(ctx.app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ avatarData: null });

    expect(clearRes.status).toBe(200);
    expect(clearRes.body.avatarData).toBeNull();
  });

  it('rechaza avatar o foto de vehículo con formato inválido', async () => {
    const badAvatar = await request(ctx.app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ avatarData: 'data:text/html;base64,PHNjcmlwdD4=' });
    expect(badAvatar.status).toBe(400);

    const badPhoto = await request(ctx.app)
      .put(`/api/v1/devices/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ photoData: 'https://evil.example/a.png' });
    expect(badPhoto.status).toBe(400);
  });

  it('persiste iconKey, iconColor y photoData al crear y editar vehículos', async () => {
    const createRes = await request(ctx.app)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        uniqueId: '998877665544332',
        name: 'Mazda CX-5',
        plate: 'KTR-901',
        vehicleType: 'car',
        iconKey: 'car_suv',
        iconColor: '#10b981',
        photoData: SAMPLE_TINY_PNG,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.iconKey).toBe('car_suv');
    expect(createRes.body.iconColor).toBe('#10b981');
    expect(createRes.body.photoData).toBe(SAMPLE_TINY_PNG);

    const updateRes = await request(ctx.app)
      .put(`/api/v1/devices/${createRes.body.id}`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        iconKey: 'moto_sport',
        iconColor: '#f59e0b',
        photoData: null,
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.iconKey).toBe('moto_sport');
    expect(updateRes.body.iconColor).toBe('#f59e0b');
    expect(updateRes.body.photoData).toBeNull();

    const newIconRes = await request(ctx.app)
      .put(`/api/v1/devices/${createRes.body.id}`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        iconKey: 'moto_cross',
      });

    expect(newIconRes.status).toBe(200);
    expect(newIconRes.body.iconKey).toBe('moto_cross');
  });

  it('bloquea comandos de motor con 402 si la suscripción venció y permite al admin operar y renovar', async () => {
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();
    const expireRes = await request(ctx.app)
      .put(`/api/v1/admin/devices/${carlosDeviceId}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planName: 'Plan Básico', expiresAt: pastIso });

    expect(expireRes.status).toBe(200);
    expect(expireRes.body.isExpired).toBe(true);
    expect(expireRes.body.planName).toBe('Plan Básico');

    const blockedClient = await request(ctx.app)
      .post(`/api/v1/devices/${carlosDeviceId}/lock`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ forceImmediate: true });
    expect(blockedClient.status).toBe(402);

    const adminLock = await request(ctx.app)
      .post(`/api/v1/devices/${carlosDeviceId}/lock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ forceImmediate: true });
    expect(adminLock.status).toBe(200);

    const futureIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const renewRes = await request(ctx.app)
      .put(`/api/v1/admin/devices/${carlosDeviceId}/subscription`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planName: 'Plan Pro', expiresAt: futureIso });
    expect(renewRes.status).toBe(200);
    expect(renewRes.body.isExpired).toBe(false);

    const clientUnlock = await request(ctx.app)
      .post(`/api/v1/devices/${carlosDeviceId}/unlock`)
      .set('Authorization', `Bearer ${clientToken}`);
    expect(clientUnlock.status).toBe(200);
  });

  it('registra acciones sensibles en audit_logs y restringe el acceso a admin', async () => {
    await request(ctx.app)
      .post(`/api/v1/devices/${carlosDeviceId}/unlock`)
      .set('Authorization', `Bearer ${clientToken}`);

    const clientAudit = await request(ctx.app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(clientAudit.status).toBe(403);

    const adminAudit = await request(ctx.app)
      .get('/api/v1/admin/audit-logs?limit=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
    expect(Array.isArray(adminAudit.body)).toBe(true);
    expect(adminAudit.body.some((e: { action: string }) => e.action === 'engine_unlock')).toBe(true);
  });

  it('expone banderas de entorno en /api/v1/health', async () => {
    const health = await request(ctx.app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.features).toHaveProperty('showDemoAccounts');
    expect(health.body.features).toHaveProperty('clientSandbox');
  });

  it('permite al admin editar empresa, usuario con cambio de contraseña y dispositivo con IMEI', async () => {
    const compList = await request(ctx.app)
      .get('/api/v1/admin/companies')
      .set('Authorization', `Bearer ${adminToken}`);
    const compId = compList.body[0].id;

    const compUpd = await request(ctx.app)
      .put(`/api/v1/admin/companies/${compId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Domicilios Rápidos Editada', maxVehicles: 30, phone: '+57 300 111 2222' });
    expect(compUpd.status).toBe(200);
    expect(compUpd.body.name).toBe('Domicilios Rápidos Editada');
    expect(compUpd.body.maxVehicles).toBe(30);

    const usersRes = await request(ctx.app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    const carlos = usersRes.body.find((u: { email: string }) => u.email === 'carlos@cliente.gps');

    const userUpd = await request(ctx.app)
      .put(`/api/v1/admin/users/${carlos.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Carlos Editado', phone: '+57 315 000 9999', password: 'NuevaPassword99!' });
    expect(userUpd.status).toBe(200);
    expect(userUpd.body.name).toBe('Carlos Editado');

    const newLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'carlos@cliente.gps', password: 'NuevaPassword99!' });
    expect(newLogin.status).toBe(200);

    const devUpd = await request(ctx.app)
      .put(`/api/v1/devices/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ uniqueId: '888777666555444', plate: 'NEW-99Z' });
    expect(devUpd.status).toBe(200);
    expect(devUpd.body.uniqueId).toBe('888777666555444');
    expect(devUpd.body.plate).toBe('NEW-99Z');

    // Duplicar IMEI de otro dispositivo debe devolver 409
    const dupImei = await request(ctx.app)
      .put(`/api/v1/devices/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ uniqueId: '356938035643820' });
    expect(dupImei.status).toBe(409);
  });
});
