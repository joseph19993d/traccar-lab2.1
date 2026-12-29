import request from 'supertest';
import { AppContext, createApp } from '../src/app';

export interface TestSession {
  ctx: AppContext;
  adminToken: string;
  carlosToken: string;
  lauraToken: string;
  carlosMoto1Id: number;
  carlosMoto2Id: number;
  lauraMotoId: number;
}

/**
 * Inicializa un servidor aislado en SQLite :memory: con usuarios demo listos para testear.
 */
export async function setupTestSession(): Promise<TestSession> {
  process.env.NODE_ENV = 'test';
  process.env.TRACCAR_MODE = 'simulator';
  process.env.GEOCODER_ENABLED = 'false';

  const ctx = await createApp({ dbPath: ':memory:' });

  const adminLogin = await request(ctx.app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@mototrack.gps', password: 'Admin1234!' });
  const carlosLogin = await request(ctx.app)
    .post('/api/v1/auth/login')
    .send({ email: 'carlos@cliente.gps', password: 'Cliente1234!' });
  const lauraLogin = await request(ctx.app)
    .post('/api/v1/auth/login')
    .send({ email: 'laura@cliente.gps', password: 'Cliente1234!' });

  const adminDevices = await request(ctx.app)
    .get('/api/v1/devices')
    .set('Authorization', `Bearer ${adminLogin.body.accessToken}`);

  const devices = adminDevices.body as Array<{ id: number; plate: string }>;
  const carlosMoto1Id = devices.find((d) => d.plate === 'ABC-12F')!.id;
  const carlosMoto2Id = devices.find((d) => d.plate === 'XYZ-89G')!.id;
  const lauraMotoId = devices.find((d) => d.plate === 'KLM-45H')!.id;

  return {
    ctx,
    adminToken: adminLogin.body.accessToken,
    carlosToken: carlosLogin.body.accessToken,
    lauraToken: lauraLogin.body.accessToken,
    carlosMoto1Id,
    carlosMoto2Id,
    lauraMotoId,
  };
}
