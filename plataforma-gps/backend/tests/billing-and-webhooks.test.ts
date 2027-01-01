import crypto from 'crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppContext, createApp } from '../src/app';

describe('Modo Profesional: Cobranza, Medios de Pago, Gastos y Webhooks n8n', () => {
  let ctx: AppContext;
  let adminToken: string;
  let clientToken: string;
  let lauraToken: string;
  let carlosDeviceId: number;
  let lauraDeviceId: number;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    ctx = await createApp({
      dbPath: ':memory:',
      skipSeed: false,
      n8nWebhookSecret: 'test-n8n-secret-123',
      webhookFetch: fetchMock as unknown as typeof fetch,
    });

    const adminLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@mototrack.gps', password: 'Admin1234!' });
    adminToken = adminLogin.body.accessToken;

    const clientLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'carlos@cliente.gps', password: 'Cliente1234!' });
    clientToken = clientLogin.body.accessToken;

    const lauraLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'laura@cliente.gps', password: 'Cliente1234!' });
    lauraToken = lauraLogin.body.accessToken;

    const carlosDevs = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${clientToken}`);
    carlosDeviceId = carlosDevs.body[0].id;

    const lauraDevs = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${lauraToken}`);
    lauraDeviceId = lauraDevs.body[0].id;
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('restringe los endpoints /api/v1/billing/admin/* solo a administradores', async () => {
    const res = await request(ctx.app)
      .get('/api/v1/billing/admin/summary')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(res.status).toBe(403);

    const myRes = await request(ctx.app)
      .get('/api/v1/billing/my-status')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.paymentMethods.length).toBeGreaterThanOrEqual(2);
    expect(myRes.body.fullPaywall).toBe(false);
  });

  it('oculta rastreo, activa paywall y bloquea API con 402 cuando la moto está en mora con hide_tracking', async () => {
    // Laura solo tiene 1 moto -> al suspenderla se activa fullPaywall
    const upd = await request(ctx.app)
      .put(`/api/v1/billing/admin/devices/${lauraDeviceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        monthlyFee: 50000,
        billingStatus: 'overdue',
        billingAction: 'hide_tracking',
        billingNote: 'Mensualidad vencida hace 5 días',
      });
    expect(upd.status).toBe(200);
    expect(upd.body.isRestrictedForClient).toBe(true);

    // Laura ve fullPaywall: true en my-status
    const statusRes = await request(ctx.app)
      .get('/api/v1/billing/my-status')
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.fullPaywall).toBe(true);
    expect(statusRes.body.totalDue).toBe(50000);

    // Backend oculta lastPosition y geofence en GET /devices
    const devList = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(devList.status).toBe(200);
    expect(devList.body[0].accessRestricted).toBe(true);
    expect(devList.body[0].lastPosition).toBeNull();
    expect(devList.body[0].geofence).toBeNull();

    // Location, route y lock devuelven 402 para Laura
    const locRes = await request(ctx.app)
      .get(`/api/v1/devices/${lauraDeviceId}/location`)
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(locRes.status).toBe(402);
    expect(locRes.body.code).toBe('PAYMENT_REQUIRED');

    const routeRes = await request(ctx.app)
      .get(`/api/v1/devices/${lauraDeviceId}/route`)
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(routeRes.status).toBe(402);

    // El administrador SÍ sigue viendo la ubicación real sin restricciones
    const adminList = await request(ctx.app)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${adminToken}`);
    const lauraForAdmin = adminList.body.find((d: { id: number }) => d.id === lauraDeviceId);
    expect(lauraForAdmin.accessRestricted).toBe(false);
    expect(lauraForAdmin.lastPosition).not.toBeNull();
  });

  it('calcula recaudo mensual, gastos y utilidad neta y gestiona medios de pago', async () => {
    const pmRes = await request(ctx.app)
      .post('/api/v1/billing/admin/payment-methods')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Daviplata',
        type: 'daviplata',
        accountHolder: 'MotoTrack SAS',
        accountNumber: '311 222 3333',
        instructions: 'Enviar foto del recibo',
      });
    expect(pmRes.status).toBe(201);

    const month = new Date().toISOString().slice(0, 7);
    const payRes = await request(ctx.app)
      .post('/api/v1/billing/admin/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        deviceId: carlosDeviceId,
        paymentMethodId: pmRes.body.id,
        amount: 45000,
        billingMonth: month,
        reference: 'DP-001',
        extendDays: 30,
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.payment.paymentMethodName).toBe('Daviplata');
    expect(payRes.body.device.billingStatus).toBe('paid');

    const expRes = await request(ctx.app)
      .post('/api/v1/billing/admin/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        category: 'SIM M2M',
        description: 'Paquete datos 50 SIMs',
        amount: 18000,
        expenseDate: `${month}-05`,
      });
    expect(expRes.status).toBe(201);

    const summary = await request(ctx.app)
      .get(`/api/v1/billing/admin/summary?month=${month}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.revenue).toBe(45000);
    expect(summary.body.expenses).toBe(18000);
    expect(summary.body.netProfit).toBe(27000);
    expect(summary.body.recentMonths).toHaveLength(6);
  });

  it('envía webhooks firmados con HMAC-SHA256 hacia n8n y registra el historial de entregas', async () => {
    const secret = 'mi-clave-secreta-n8n';
    const subRes = await request(ctx.app)
      .post('/api/v1/billing/admin/webhooks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'n8n WhatsApp Cobranza',
        url: 'https://n8n.example.com/webhook/mototrack',
        secret,
        events: ['billing.reminder', 'webhook.test'],
        autoRemindDaysBefore: 3,
      });
    expect(subRes.status).toBe(201);
    expect(subRes.body.hasSecret).toBe(true);

    // Probar envío de prueba
    const testRes = await request(ctx.app)
      .post(`/api/v1/billing/admin/webhooks/${subRes.body.id}/test`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(testRes.status).toBe(200);
    expect(testRes.body.success).toBe(true);
    expect(testRes.body.statusCode).toBe(200);

    // Verificar firma HMAC real en la llamada saliente
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, opts] = fetchMock.mock.calls[0];
    const expectedSig =
      'sha256=' + crypto.createHmac('sha256', secret).update(String(opts.body)).digest('hex');
    expect((opts.headers as Record<string, string>)['X-MotoTrack-Signature']).toBe(expectedSig);
    expect((opts.headers as Record<string, string>)['X-MotoTrack-Event']).toBe('webhook.test');

    // Disparar recordatorio manual
    const remindRes = await request(ctx.app)
      .post(`/api/v1/billing/admin/devices/${carlosDeviceId}/remind`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(remindRes.status).toBe(200);
    expect(remindRes.body.webhooksTriggered).toBe(1);

    // Consultar entregas guardadas
    const logsRes = await request(ctx.app)
      .get('/api/v1/billing/admin/webhooks/deliveries')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.length).toBeGreaterThanOrEqual(2);
  });

  it('recibe pagos entrantes desde n8n, valida secreto y reactiva dispositivo suspendido', async () => {
    await request(ctx.app)
      .put(`/api/v1/billing/admin/devices/${lauraDeviceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        billingStatus: 'overdue',
        billingAction: 'lock_and_hide',
        monthlyFee: 45000,
      });

    // Rechaza secreto incorrecto
    const bad = await request(ctx.app)
      .post('/api/v1/webhooks/n8n/payment')
      .set('X-Webhook-Secret', 'wrong-secret')
      .send({ plate: 'KLM-45H', amount: 45000 });
    expect(bad.status).toBe(401);

    // Acepta secreto correcto, registra pago y reactiva acceso + desbloquea motor
    const good = await request(ctx.app)
      .post('/api/v1/webhooks/n8n/payment')
      .set('X-Webhook-Secret', 'test-n8n-secret-123')
      .send({
        plate: 'KLM-45H',
        amount: 45000,
        paymentMethodName: 'Nequi Bot',
        reference: 'NEQ-9988',
        extendDays: 30,
        unlockEngine: true,
      });
    expect(good.status).toBe(201);
    expect(good.body.ok).toBe(true);
    expect(good.body.device.billingStatus).toBe('paid');
    expect(good.body.device.engineLocked).toBe(false);

    const statusAfter = await request(ctx.app)
      .get('/api/v1/billing/my-status')
      .set('Authorization', `Bearer ${lauraToken}`);
    expect(statusAfter.body.fullPaywall).toBe(false);
  });

  it('evalúa vencimientos y recordatorios automáticos con BillingScheduler', async () => {
    const soonIso = new Date(Date.now() + 2 * 86_400_000).toISOString();
    await request(ctx.app)
      .put(`/api/v1/billing/admin/devices/${carlosDeviceId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expiresAt: soonIso, billingStatus: 'paid', monthlyFee: 45000 });

    const res = await request(ctx.app)
      .post('/api/v1/billing/admin/run-check')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.remindersSent).toBeGreaterThanOrEqual(1);
  });
});
