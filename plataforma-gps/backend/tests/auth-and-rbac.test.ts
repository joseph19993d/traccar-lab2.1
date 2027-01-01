import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestSession, setupTestSession } from './helpers';

describe('Auth y control de acceso por rol (Admin vs Clientes aislados)', () => {
  let s: TestSession;

  beforeEach(async () => {
    s = await setupTestSession();
  });

  afterEach(async () => {
    await s.ctx.db.close();
  });

  it('rechaza peticiones protegidas sin token Bearer JWT', async () => {
    const res = await request(s.ctx.app).get('/api/v1/devices');
    expect(res.status).toBe(401);
  });

  it('permite registrar un nuevo cliente siempre con rol client', async () => {
    const res = await request(s.ctx.app).post('/api/v1/auth/register').send({
      name: 'Nuevo Cliente',
      email: 'nuevo@cliente.gps',
      password: 'Password123!',
      role: 'admin', // Intento de escalada ignorado por el backend
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('client');
    expect(res.body.accessToken).toBeTruthy();
  });

  it('permite renovar accessToken con refreshToken', async () => {
    const login = await request(s.ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'carlos@cliente.gps', password: 'Cliente1234!' });
    const refreshed = await request(s.ctx.app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.accessToken).toBeTruthy();
  });

  it('permite a un cliente ver y editar únicamente su propio perfil', async () => {
    const res = await request(s.ctx.app)
      .put('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ name: 'Carlos Editado', phone: '+57 301 999 0000' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Carlos Editado');
  });

  it('aísla dispositivos: Carlos solo ve sus 2 motos y Laura solo ve su moto', async () => {
    const carlosRes = await request(s.ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(carlosRes.body).toHaveLength(2);

    const lauraRes = await request(s.ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${s.lauraToken}`);
    expect(lauraRes.body).toHaveLength(1);
    expect(lauraRes.body[0].plate).toBe('KLM-45H');
  });

  it('bloquea con 403 cuando un cliente intenta ver, editar o bloquear la moto de otro cliente', async () => {
    const getOther = await request(s.ctx.app)
      .get(`/api/v1/devices/${s.lauraMotoId}`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(getOther.status).toBe(403);

    const editOther = await request(s.ctx.app)
      .put(`/api/v1/devices/${s.lauraMotoId}`)
      .set('Authorization', `Bearer ${s.carlosToken}`)
      .send({ name: 'Hackeada' });
    expect(editOther.status).toBe(403);

    const lockOther = await request(s.ctx.app)
      .post(`/api/v1/devices/${s.lauraMotoId}/lock`)
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(lockOther.status).toBe(403);
  });

  it('bloquea con 403 los endpoints /api/v1/admin/* para un cliente', async () => {
    const res = await request(s.ctx.app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${s.carlosToken}`);
    expect(res.status).toBe(403);
  });

  it('permite al administrador ver todo, crear clientes y reasignar una moto', async () => {
    const dash = await request(s.ctx.app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${s.adminToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.totalDevices).toBe(3);

    const created = await request(s.ctx.app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${s.adminToken}`)
      .send({
        name: 'Cliente Nuevo',
        email: 'flota@cliente.gps',
        password: 'Password123!',
        role: 'client',
      });
    expect(created.status).toBe(201);

    const assign = await request(s.ctx.app)
      .post(`/api/v1/admin/devices/${s.lauraMotoId}/assign`)
      .set('Authorization', `Bearer ${s.adminToken}`)
      .send({ ownerId: created.body.id });
    expect(assign.status).toBe(200);
    expect(assign.body.ownerId).toBe(created.body.id);
  });
});
