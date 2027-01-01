import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext, createApp } from '../src/app';
import { extractColombianPlateDigits } from '../src/services/picoPlacaService';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('Documentos legales (SOAT/Tecnomecánica/etc.) y Pico y Placa Colombia', () => {
  let ctx: AppContext;
  let adminToken: string;
  let carlosToken: string;
  let lauraToken: string;
  let carlosDeviceId: number;
  let lauraDeviceId: number;
  let complianceFetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    complianceFetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('api-colombia.com')) {
        return new Response(
          JSON.stringify([
            { date: '2027-01-01T00:00:00', name: 'Año Nuevo' },
            { date: '2027-07-20T00:00:00', name: 'Día de la Independencia' },
          ]),
          { status: 200 }
        );
      }
      return new Response('[]', { status: 404 });
    });

    ctx = await createApp({
      dbPath: ':memory:',
      skipSeed: false,
      complianceFetch: complianceFetchMock as unknown as typeof fetch,
    });

    const adminLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@mototrack.gps', password: 'Admin1234!' });
    adminToken = adminLogin.body.accessToken;

    const carlosLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'carlos@cliente.gps', password: 'Cliente1234!' });
    carlosToken = carlosLogin.body.accessToken;

    const lauraLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'laura@cliente.gps', password: 'Cliente1234!' });
    lauraToken = lauraLogin.body.accessToken;

    const carlosDevs = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${carlosToken}`);
    carlosDeviceId = carlosDevs.body[0].id;

    const lauraDevs = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${lauraToken}`);
    lauraDeviceId = lauraDevs.body[0].id;
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('extrae correctamente dígitos numéricos de placas de moto y carro colombianas', () => {
    const moto = extractColombianPlateDigits('ABC-12F');
    expect(moto.valid).toBe(true);
    expect(moto.firstDigit).toBe(1);
    expect(moto.lastDigit).toBe(2);

    const car = extractColombianPlateDigits('KTR-901');
    expect(car.valid).toBe(true);
    expect(car.firstDigit).toBe(9);
    expect(car.lastDigit).toBe(1);

    const empty = extractColombianPlateDigits('SINPLACA');
    expect(empty.valid).toBe(false);
  });

  it('permite crear, editar y aislar documentos legales con foto y alertas 30/15/7/1 días sin duplicar', async () => {
    const in6Days = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);

    // Carlos crea su SOAT con foto adjunta
    const createRes = await request(ctx.app)
      .post('/api/v1/compliance/documents')
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({
        deviceId: carlosDeviceId,
        docType: 'soat',
        documentNumber: 'SOAT-2027-99',
        issuer: 'Seguros Bolívar',
        expiresAt: in6Days,
        fileData: TINY_PNG,
        fileName: 'soat.png',
        notifyDays: [30, 15, 7, 1],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('expiring_soon');
    expect(createRes.body.fileData).toBe(TINY_PNG);

    // Laura NO puede ver ni borrar el documento de Carlos
    const lauraList = await request(ctx.app)
      .get('/api/v1/compliance/documents')
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(lauraList.status).toBe(200);
    expect(lauraList.body.length).toBe(0);

    const lauraDel = await request(ctx.app)
      .delete(`/api/v1/compliance/documents/${createRes.body.id}`)
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(lauraDel.status).toBe(403);

    // Primera ejecución envía alerta (hito 7 días)
    const run1 = await request(ctx.app)
      .post('/api/v1/compliance/check')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run1.status).toBe(200);
    expect(run1.body.documentsNotified).toBe(1);

    // Segunda ejecución inmediata NO duplica la notificación
    const run2 = await request(ctx.app)
      .post('/api/v1/compliance/check')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run2.status).toBe(200);
    expect(run2.body.documentsNotified).toBe(0);
  });

  it('evalúa Pico y Placa respetando festivos de API-Colombia y reglas de moto por primer dígito (Medellín)', async () => {
    // 2027-01-01 es Año Nuevo (festivo) -> incluso si aplica, debe retornar holiday
    const holidayEval = await ctx.picoPlacaService.evaluateForDevice({
      plate: 'ABC-12F',
      vehicleType: 'moto',
      config: {
        deviceId: carlosDeviceId,
        enabled: true,
        city: 'medellin',
        exempt: false,
        exemptReason: null,
        customDays: [],
        startTime: '05:00',
        endTime: '20:00',
        notifyMorning: true,
        notifyOnMovement: true,
        lastAlertDate: null,
        lastMovementAlertDate: null,
        updatedAt: null,
      },
      referenceDate: new Date('2027-01-01T14:00:00-05:00'),
    });
    expect(holidayEval.status).toBe('holiday');
    expect(holidayEval.holidaySource).toBe('api-colombia');
    expect(holidayEval.restrictedToday).toBe(false);

    // Miércoles 2027-01-06 a las 09:00 en Medellín: restringe dígitos [1, 8]
    // Moto "ABC-12F" -> primer dígito es 1 -> TIENE Pico y Placa AHORA
    const restrictedNow = await ctx.picoPlacaService.evaluateForDevice({
      plate: 'ABC-12F',
      vehicleType: 'moto',
      config: {
        deviceId: carlosDeviceId,
        enabled: true,
        city: 'medellin',
        exempt: false,
        exemptReason: null,
        customDays: [],
        startTime: '05:00',
        endTime: '20:00',
        notifyMorning: true,
        notifyOnMovement: true,
        lastAlertDate: null,
        lastMovementAlertDate: null,
        updatedAt: null,
      },
      referenceDate: new Date('2027-01-06T09:00:00-05:00'),
    });
    expect(restrictedNow.status).toBe('restricted_now');
    expect(restrictedNow.restrictedToday).toBe(true);
    expect(restrictedNow.restrictedNow).toBe(true);
    expect(restrictedNow.digitChecked).toBe(1);

    // En Bogotá, moto está exenta
    const bogotaMoto = await ctx.picoPlacaService.evaluateForDevice({
      plate: 'ABC-12F',
      vehicleType: 'moto',
      config: {
        deviceId: carlosDeviceId,
        enabled: true,
        city: 'bogota',
        exempt: false,
        exemptReason: null,
        customDays: [],
        startTime: '06:00',
        endTime: '21:00',
        notifyMorning: true,
        notifyOnMovement: true,
        lastAlertDate: null,
        lastMovementAlertDate: null,
        updatedAt: null,
      },
      referenceDate: new Date('2027-01-06T09:00:00-05:00'),
    });
    expect(bogotaMoto.status).toBe('free');
    expect(bogotaMoto.restrictedToday).toBe(false);
  });

  it('permite configurar Pico y Placa por dispositivo y protege el acceso entre clientes', async () => {
    const saveRes = await request(ctx.app)
      .put(`/api/v1/compliance/pico-placa/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${carlosToken}`)
      .send({
        enabled: true,
        city: 'medellin',
        startTime: '05:00',
        endTime: '20:00',
        notifyMorning: true,
        notifyOnMovement: true,
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.config.city).toBe('medellin');
    expect(saveRes.body.config.enabled).toBe(true);

    // Laura no puede modificar la moto de Carlos
    const forbidden = await request(ctx.app)
      .put(`/api/v1/compliance/pico-placa/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${lauraToken}`)
      .send({ enabled: false });
    expect(forbidden.status).toBe(403);

    const overview = await request(ctx.app)
      .get('/api/v1/compliance/pico-placa')
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.items.length).toBe(1);
    expect(overview.body.items[0].deviceId).toBe(lauraDeviceId);
  });
});
