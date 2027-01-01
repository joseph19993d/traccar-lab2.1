import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { AppDatabase } from '../db/database';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { AlarmEngine } from '../services/alarmEngine';
import { BillingScheduler } from '../services/billingScheduler';
import { TraccarClient } from '../services/traccarClient';
import { WebhookDispatcher } from '../services/webhookDispatcher';
import { WsHub } from '../services/wsHub';
import {
  BILLING_ACTIONS,
  BILLING_STATUSES,
  BillingExpenseRow,
  BillingPaymentRow,
  DeviceRow,
  PAYMENT_METHOD_TYPES,
  PaymentMethodRow,
  WEBHOOK_EVENTS,
  WebhookDeliveryRow,
  WebhookSubscriptionRow,
  toBillingExpenseDTO,
  toBillingPaymentDTO,
  toDeviceDTO,
  toPaymentMethodDTO,
  toWebhookDeliveryDTO,
  toWebhookSubscriptionDTO,
} from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';
import { logAudit } from '../utils/audit';

interface BillingDeviceJoinRow extends DeviceRow {
  owner_phone?: string | null;
}

export function isDeviceBillingRestricted(d: DeviceRow, role: string): boolean {
  if (role === 'admin') return false;
  const action = d.billing_action || 'warn_only';
  if (action !== 'hide_tracking' && action !== 'lock_and_hide') return false;
  if (d.billing_status === 'exempt') return false;
  const isOverdue =
    d.billing_status === 'overdue' ||
    Boolean(d.expires_at && Number.isFinite(Date.parse(d.expires_at)) && Date.parse(d.expires_at) < Date.now());
  return isOverdue;
}

const currentMonthStr = () => new Date().toISOString().slice(0, 7);

function getRecentMonths(baseMonth: string, count = 6): string[] {
  const [yRaw, mRaw] = baseMonth.split('-').map(Number);
  const year = Number.isInteger(yRaw) ? yRaw : new Date().getUTCFullYear();
  const month = Number.isInteger(mRaw) && mRaw >= 1 && mRaw <= 12 ? mRaw : new Date().getUTCMonth() + 1;
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(year, month - 1 - i, 1));
    out.push(dt.toISOString().slice(0, 7));
  }
  return out;
}

const paymentMethodSchema = z.object({
  name: z.string().min(2).max(80),
  type: z.enum(PAYMENT_METHOD_TYPES).default('bank'),
  accountHolder: z.string().max(120).nullable().optional(),
  accountNumber: z.string().max(120).nullable().optional(),
  instructions: z.string().max(500).nullable().optional(),
  paymentUrl: z.string().max(300).nullable().optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

const deviceBillingUpdateSchema = z.object({
  planName: z.string().max(60).nullable().optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  monthlyFee: z.number().min(0).max(100_000_000).optional(),
  billingStatus: z.enum(BILLING_STATUSES).optional(),
  billingAction: z.enum(BILLING_ACTIONS).optional(),
  billingNote: z.string().max(500).nullable().optional(),
  applyActionNow: z.boolean().optional(),
});

const createPaymentSchema = z.object({
  deviceId: z.number().int().positive().nullable().optional(),
  paymentMethodId: z.number().int().positive().nullable().optional(),
  paymentMethodName: z.string().max(80).nullable().optional(),
  amount: z.number().positive().max(1_000_000_000),
  currency: z.string().max(10).optional(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  reference: z.string().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  paidAt: z.string().max(40).optional(),
  extendDays: z.number().int().min(0).max(3650).optional(),
  unlockEngine: z.boolean().optional(),
});

const expenseSchema = z.object({
  category: z.string().min(2).max(60),
  description: z.string().min(2).max(180),
  amount: z.number().positive().max(1_000_000_000),
  currency: z.string().max(10).optional(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(500).nullable().optional(),
});

const webhookSubSchema = z.object({
  name: z.string().min(2).max(100),
  url: z
    .string()
    .url('Ingresa una URL válida (http:// o https://)')
    .refine((v) => v.startsWith('http://') || v.startsWith('https://'), 'Solo se permiten URLs http/https'),
  secret: z.string().max(200).nullable().optional(),
  events: z.array(z.union([z.enum(WEBHOOK_EVENTS), z.literal('*')])).min(1),
  customHeaders: z.record(z.string(), z.string()).optional(),
  enabled: z.boolean().optional(),
  autoRemindDaysBefore: z.number().int().min(0).max(60).optional(),
});

async function getJoinedDevice(db: AppDatabase, id: number): Promise<BillingDeviceJoinRow | undefined> {
  return db.get<BillingDeviceJoinRow>(
    `SELECT d.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, c.name AS company_name
     FROM devices d
     JOIN users u ON u.id = d.owner_id
     LEFT JOIN companies c ON c.id = d.company_id
     WHERE d.id = ?`,
    [id]
  );
}

async function applyOverdueEngineLock(params: {
  db: AppDatabase;
  traccarClient: TraccarClient;
  device: BillingDeviceJoinRow;
  nowIso: string;
}): Promise<'none' | 'locked' | 'pending_stop'> {
  const { db, traccarClient, device, nowIso } = params;
  if (device.engine_locked === 1) return 'none';
  if (device.last_speed_kmh > 20) {
    await db.run('UPDATE devices SET pending_lock = 1 WHERE id = ?', [device.id]);
    await db.run(
      `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
       VALUES (?, NULL, 'engineStop', 'alarm', 'pending_stop', ?, ?)`,
      [
        device.id,
        `Corte por mora puesto en espera de seguridad (${device.last_speed_kmh} km/h > 20 km/h).`,
        nowIso,
      ]
    );
    return 'pending_stop';
  }
  const dispatch = await traccarClient.sendEngineCommand(device.traccar_device_id, 'engineStop');
  await db.run(
    'UPDATE devices SET engine_locked = 1, pending_lock = 0, last_ignition = 0 WHERE id = ?',
    [device.id]
  );
  await db.run(
    `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
     VALUES (?, NULL, 'engineStop', 'alarm', ?, ?, ?)`,
    [device.id, dispatch.status, `Motor bloqueado por falta de pago. ${dispatch.detail}`, nowIso]
  );
  return 'locked';
}

async function recordPaymentAndActivate(params: {
  db: AppDatabase;
  traccarClient: TraccarClient;
  alarmEngine: AlarmEngine;
  wsHub: WsHub;
  webhookDispatcher: WebhookDispatcher;
  device: BillingDeviceJoinRow | null;
  amount: number;
  currency: string;
  paymentMethodId: number | null;
  paymentMethodName: string | null;
  billingMonth: string;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  extendDays: number;
  unlockEngine: boolean;
  recordedByName: string;
  source: 'admin' | 'n8n';
}) {
  const {
    db,
    traccarClient,
    alarmEngine,
    wsHub,
    webhookDispatcher,
    device,
    amount,
    currency,
    paymentMethodId,
    paymentMethodName,
    billingMonth,
    reference,
    notes,
    paidAt,
    extendDays,
    unlockEngine,
    recordedByName,
    source,
  } = params;

  const nowIso = new Date().toISOString();
  const inserted = await db.run(
    `INSERT INTO billing_payments (
      device_id, user_id, device_name, client_name,
      payment_method_id, payment_method_name,
      amount, currency, billing_month, reference, notes,
      paid_at, recorded_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      device?.id ?? null,
      device?.owner_id ?? null,
      device ? `${device.name}${device.plate ? ` (${device.plate})` : ''}` : null,
      device?.owner_name ?? null,
      paymentMethodId,
      paymentMethodName,
      amount,
      currency,
      billingMonth,
      reference,
      notes,
      paidAt,
      recordedByName,
      nowIso,
    ]
  );

  let updatedDeviceDto = null;
  if (device) {
    let nextExpires = device.expires_at ?? null;
    if (extendDays > 0) {
      const baseMs =
        device.expires_at && Number.isFinite(Date.parse(device.expires_at)) && Date.parse(device.expires_at) > Date.now()
          ? Date.parse(device.expires_at)
          : Date.now();
      nextExpires = new Date(baseMs + extendDays * 86_400_000).toISOString();
    }

    await db.run(
      `UPDATE devices SET billing_status = 'paid', expires_at = ? WHERE id = ?`,
      [nextExpires, device.id]
    );

    if (unlockEngine && device.engine_locked === 1) {
      const dispatch = await traccarClient.sendEngineCommand(device.traccar_device_id, 'engineResume');
      await db.run('UPDATE devices SET engine_locked = 0, pending_lock = 0 WHERE id = ?', [device.id]);
      await db.run(
        `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
         VALUES (?, NULL, 'engineResume', 'manual', ?, ?, ?)`,
        [device.id, dispatch.status, `Reactivación automática por pago registrado (${source}).`, nowIso]
      );
    }

    await alarmEngine.createNotification({
      userId: device.owner_id,
      deviceId: device.id,
      type: 'payment_received',
      severity: 'info',
      title: `Pago confirmado — ${device.name}`,
      message: `Recibimos tu pago de $${amount.toLocaleString('es-CO')} ${currency}${
        paymentMethodName ? ` por ${paymentMethodName}` : ''
      }.${nextExpires ? ` Servicio activo hasta ${new Date(nextExpires).toLocaleDateString('es-CO')}.` : ''}`,
      lat: device.last_lat,
      lng: device.last_lng,
    });

    const reloaded = await getJoinedDevice(db, device.id);
    if (reloaded) {
      updatedDeviceDto = toDeviceDTO(reloaded);
      wsHub.broadcastToDeviceSubscribers(device.owner_id, 'device_update', updatedDeviceDto);
    }
  }

  const paymentRow = (await db.get<BillingPaymentRow>(
    'SELECT * FROM billing_payments WHERE id = ?',
    [inserted.lastInsertId]
  ))!;
  const paymentDto = toBillingPaymentDTO(paymentRow);

  await webhookDispatcher.emit('payment.received', {
    paymentId: paymentDto.id,
    source,
    amount,
    currency,
    billingMonth,
    reference,
    paymentMethodName,
    deviceId: device?.id ?? null,
    uniqueId: device?.unique_id ?? null,
    deviceName: device?.name ?? null,
    plate: device?.plate ?? null,
    clientName: device?.owner_name ?? null,
    clientPhone: device?.owner_phone ?? null,
    clientEmail: device?.owner_email ?? null,
    expiresAt: updatedDeviceDto?.expiresAt ?? null,
  });

  return { payment: paymentDto, device: updatedDeviceDto };
}

export function createBillingRouter(
  db: AppDatabase,
  traccarClient: TraccarClient,
  alarmEngine: AlarmEngine,
  wsHub: WsHub,
  webhookDispatcher: WebhookDispatcher,
  billingScheduler: BillingScheduler
): Router {
  const router = Router();
  const auth = requireAuth(db);

  // =========================================================================
  // ESTADO DE PAGO DEL USUARIO AUTENTICADO (Cliente o Admin)
  // =========================================================================
  router.get(
    '/my-status',
    auth,
    asyncHandler(async (req, res) => {
      const methodsRows = await db.all<PaymentMethodRow>(
        'SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort_order ASC, id ASC'
      );
      const userDevices = await db.all<BillingDeviceJoinRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.owner_id = ?
         ORDER BY d.id ASC`,
        [req.user!.id]
      );

      const deviceItems = userDevices.map((d) => {
        const expMs = d.expires_at ? Date.parse(d.expires_at) : NaN;
        const isExpired = Number.isFinite(expMs) && expMs < Date.now();
        const restricted = isDeviceBillingRestricted(d, req.user!.role);
        const daysLeft = Number.isFinite(expMs) ? Math.ceil((expMs - Date.now()) / 86_400_000) : null;
        return {
          id: d.id,
          name: d.name,
          plate: d.plate,
          planName: d.plan_name ?? null,
          monthlyFee: Number(d.monthly_fee ?? 0),
          billingStatus: d.billing_status || (isExpired ? 'overdue' : 'paid'),
          billingAction: d.billing_action || 'warn_only',
          billingNote: d.billing_note ?? null,
          expiresAt: d.expires_at ?? null,
          daysLeft,
          isExpired,
          restricted,
          engineLocked: d.engine_locked === 1,
        };
      });

      const dueDevices = deviceItems.filter(
        (d) =>
          d.billingStatus === 'overdue' ||
          d.billingStatus === 'pending' ||
          (d.isExpired && d.billingStatus !== 'exempt')
      );
      const totalDue = dueDevices.reduce((sum, d) => sum + d.monthlyFee, 0);
      const fullPaywall =
        req.user!.role !== 'admin' &&
        deviceItems.length > 0 &&
        deviceItems.every((d) => d.restricted);

      res.json({
        currency: env.BILLING_CURRENCY,
        fullPaywall,
        hasPendingOrOverdue: dueDevices.length > 0,
        totalDue,
        devices: deviceItems,
        paymentMethods: methodsRows.map(toPaymentMethodDTO),
      });
    })
  );

  // Todas las rutas siguientes son EXCLUSIVAS del Administrador
  router.use('/admin', auth, requireAdmin);

  // =========================================================================
  // RESUMEN FINANCIERO MENSUAL (Recaudo, Gastos, Utilidad, Gráfico 6 meses)
  // =========================================================================
  router.get(
    '/admin/summary',
    asyncHandler(async (req, res) => {
      const month =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : currentMonthStr();

      const revRow = await db.get<{ total: number; cnt: number }>(
        'SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt FROM billing_payments WHERE billing_month = ?',
        [month]
      );
      const expRow = await db.get<{ total: number; cnt: number }>(
        'SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt FROM billing_expenses WHERE expense_month = ?',
        [month]
      );

      const allDevices = await db.all<DeviceRow>('SELECT * FROM devices');
      let projectedMrr = 0;
      let paidCount = 0;
      let pendingCount = 0;
      let overdueCount = 0;
      let exemptCount = 0;
      let restrictedCount = 0;

      for (const d of allDevices) {
        const fee = Number(d.monthly_fee ?? 0);
        const st = d.billing_status || 'paid';
        if (st === 'exempt') {
          exemptCount += 1;
        } else {
          projectedMrr += fee;
          if (st === 'overdue' || (d.expires_at && Date.parse(d.expires_at) < Date.now())) {
            overdueCount += 1;
          } else if (st === 'pending') {
            pendingCount += 1;
          } else {
            paidCount += 1;
          }
        }
        if (isDeviceBillingRestricted(d, 'client')) restrictedCount += 1;
      }

      const revenueByMethodRows = await db.all<{ name: string; total: number; cnt: number }>(
        `SELECT COALESCE(payment_method_name, 'Sin especificar') AS name,
                COALESCE(SUM(amount), 0) AS total,
                COUNT(*) AS cnt
         FROM billing_payments
         WHERE billing_month = ?
         GROUP BY COALESCE(payment_method_name, 'Sin especificar')
         ORDER BY total DESC`,
        [month]
      );

      const expensesByCategoryRows = await db.all<{ category: string; total: number; cnt: number }>(
        `SELECT category, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS cnt
         FROM billing_expenses
         WHERE expense_month = ?
         GROUP BY category
         ORDER BY total DESC`,
        [month]
      );

      const months = getRecentMonths(month, 6);
      const recentMonths = [];
      for (const m of months) {
        const r = await db.get<{ total: number }>(
          'SELECT COALESCE(SUM(amount), 0) AS total FROM billing_payments WHERE billing_month = ?',
          [m]
        );
        const e = await db.get<{ total: number }>(
          'SELECT COALESCE(SUM(amount), 0) AS total FROM billing_expenses WHERE expense_month = ?',
          [m]
        );
        recentMonths.push({
          month: m,
          revenue: Number(r?.total || 0),
          expenses: Number(e?.total || 0),
        });
      }

      const revenue = Number(revRow?.total || 0);
      const expenses = Number(expRow?.total || 0);

      res.json({
        month,
        currency: env.BILLING_CURRENCY,
        revenue,
        paymentsCount: Number(revRow?.cnt || 0),
        expenses,
        expensesCount: Number(expRow?.cnt || 0),
        netProfit: revenue - expenses,
        projectedMrr,
        paidCount,
        pendingCount,
        overdueCount,
        exemptCount,
        restrictedCount,
        revenueByMethod: revenueByMethodRows.map((r) => ({
          name: r.name,
          total: Number(r.total || 0),
          count: Number(r.cnt || 0),
        })),
        expensesByCategory: expensesByCategoryRows.map((e) => ({
          category: e.category,
          total: Number(e.total || 0),
          count: Number(e.cnt || 0),
        })),
        recentMonths,
      });
    })
  );

  // =========================================================================
  // COBRANZA POR DISPOSITIVO (Estados, tarifas, acción de corte y aviso)
  // =========================================================================
  router.get(
    '/admin/devices',
    asyncHandler(async (_req, res) => {
      const rows = await db.all<BillingDeviceJoinRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         ORDER BY d.id ASC`
      );
      res.json(
        rows.map((d) => {
          const dto = toDeviceDTO(d);
          const expMs = d.expires_at ? Date.parse(d.expires_at) : NaN;
          const daysLeft = Number.isFinite(expMs) ? Math.ceil((expMs - Date.now()) / 86_400_000) : null;
          return {
            ...dto,
            ownerPhone: d.owner_phone ?? null,
            daysLeft,
            isRestrictedForClient: isDeviceBillingRestricted(d, 'client'),
          };
        })
      );
    })
  );

  router.put(
    '/admin/devices/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const parsed = deviceBillingUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      const existing = await getJoinedDevice(db, id);
      if (!existing) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }

      const nextPlan = parsed.data.planName !== undefined ? parsed.data.planName : existing.plan_name ?? null;
      const nextExpires =
        parsed.data.expiresAt !== undefined ? parsed.data.expiresAt : existing.expires_at ?? null;
      if (nextExpires && Number.isNaN(Date.parse(nextExpires))) {
        res.status(400).json({ error: 'Fecha de vencimiento inválida.' });
        return;
      }
      const nextFee = parsed.data.monthlyFee !== undefined ? parsed.data.monthlyFee : Number(existing.monthly_fee ?? 0);
      const nextStatus = parsed.data.billingStatus ?? existing.billing_status ?? 'paid';
      const nextAction = parsed.data.billingAction ?? existing.billing_action ?? 'warn_only';
      const nextNote = parsed.data.billingNote !== undefined ? parsed.data.billingNote : existing.billing_note ?? null;

      await db.run(
        `UPDATE devices SET
           plan_name = ?, expires_at = ?, monthly_fee = ?,
           billing_status = ?, billing_action = ?, billing_note = ?
         WHERE id = ?`,
        [nextPlan, nextExpires, nextFee, nextStatus, nextAction, nextNote, id]
      );

      let engineAction: 'none' | 'locked' | 'pending_stop' = 'none';
      const nowIso = new Date().toISOString();
      const reloadedBeforeAction = await getJoinedDevice(db, id);
      const becameOverdue = nextStatus === 'overdue' && existing.billing_status !== 'overdue';

      if (
        reloadedBeforeAction &&
        nextStatus === 'overdue' &&
        nextAction === 'lock_and_hide' &&
        parsed.data.applyActionNow !== false
      ) {
        engineAction = await applyOverdueEngineLock({
          db,
          traccarClient,
          device: reloadedBeforeAction,
          nowIso,
        });
      }

      if (reloadedBeforeAction && becameOverdue) {
        const methods = (
          await db.all<PaymentMethodRow>(
            'SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort_order ASC, id ASC'
          )
        ).map(toPaymentMethodDTO);
        await alarmEngine.createNotification({
          userId: reloadedBeforeAction.owner_id,
          deviceId: id,
          type: 'billing_overdue',
          severity: nextAction === 'lock_and_hide' || nextAction === 'hide_tracking' ? 'critical' : 'warning',
          title: `Pago pendiente / vencido — ${reloadedBeforeAction.name}`,
          message: `${nextNote ? `${nextNote} ` : ''}Por favor realiza el pago de $${nextFee.toLocaleString('es-CO')} ${env.BILLING_CURRENCY}.`,
          lat: reloadedBeforeAction.last_lat,
          lng: reloadedBeforeAction.last_lng,
        });
        const payload = {
          deviceId: id,
          uniqueId: reloadedBeforeAction.unique_id,
          deviceName: reloadedBeforeAction.name,
          plate: reloadedBeforeAction.plate,
          clientName: reloadedBeforeAction.owner_name,
          clientPhone: reloadedBeforeAction.owner_phone ?? null,
          clientEmail: reloadedBeforeAction.owner_email,
          amount: nextFee,
          currency: env.BILLING_CURRENCY,
          billingStatus: nextStatus,
          billingAction: nextAction,
          billingNote: nextNote,
          engineAction,
          paymentMethods: methods.map((m) => ({
            name: m.name,
            accountNumber: m.accountNumber,
            paymentUrl: m.paymentUrl,
          })),
        };
        void webhookDispatcher.emit('billing.overdue', payload);
        if (nextAction === 'hide_tracking' || nextAction === 'lock_and_hide') {
          void webhookDispatcher.emit('billing.device_suspended', payload);
        }
      }

      const finalRow = (await getJoinedDevice(db, id))!;
      const dto = toDeviceDTO(finalRow);
      wsHub.broadcastToDeviceSubscribers(finalRow.owner_id, 'device_update', dto);

      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'billing_device_update',
        targetType: 'device',
        targetId: id,
        detail: `Cobranza ${finalRow.name}: estado=${nextStatus}, acción=${nextAction}, tarifa=${nextFee}`,
        ipAddress: req.ip,
      });

      res.json({
        ...dto,
        ownerPhone: finalRow.owner_phone ?? null,
        isRestrictedForClient: isDeviceBillingRestricted(finalRow, 'client'),
        engineAction,
      });
    })
  );

  router.post(
    '/admin/devices/:id/remind',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const device = await getJoinedDevice(db, id);
      if (!device) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }

      const methods = (
        await db.all<PaymentMethodRow>(
          'SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort_order ASC, id ASC'
        )
      ).map(toPaymentMethodDTO);

      const customMsg = typeof req.body?.message === 'string' && req.body.message.trim()
        ? req.body.message.trim()
        : null;
      const amount = Number(device.monthly_fee ?? 0);
      const nowIso = new Date().toISOString();
      await db.run('UPDATE devices SET last_reminder_at = ? WHERE id = ?', [nowIso, id]);

      const methodSummary =
        methods.length > 0
          ? `Medios de pago: ${methods.map((m) => `${m.name}${m.accountNumber ? ` (${m.accountNumber})` : ''}`).join(', ')}.`
          : 'Consulta los medios de pago en la app.';

      const message =
        customMsg ||
        `Tienes un pago ${device.billing_status === 'overdue' ? 'vencido' : 'pendiente'} para ${device.name}${
          device.plate ? ` (${device.plate})` : ''
        }${amount > 0 ? ` por $${amount.toLocaleString('es-CO')} ${env.BILLING_CURRENCY}` : ''}. ${methodSummary}`;

      await alarmEngine.createNotification({
        userId: device.owner_id,
        deviceId: device.id,
        type: 'billing_reminder',
        severity: device.billing_status === 'overdue' ? 'critical' : 'warning',
        title: `Aviso de pago — ${device.name}`,
        message,
        lat: device.last_lat,
        lng: device.last_lng,
      });

      const deliveries = await webhookDispatcher.emit('billing.reminder', {
        deviceId: device.id,
        uniqueId: device.unique_id,
        deviceName: device.name,
        plate: device.plate,
        clientId: device.owner_id,
        clientName: device.owner_name,
        clientEmail: device.owner_email,
        clientPhone: device.owner_phone ?? null,
        amount,
        currency: env.BILLING_CURRENCY,
        billingStatus: device.billing_status,
        billingNote: device.billing_note ?? null,
        expiresAt: device.expires_at ?? null,
        message,
        paymentMethods: methods.map((m) => ({
          name: m.name,
          type: m.type,
          accountHolder: m.accountHolder,
          accountNumber: m.accountNumber,
          instructions: m.instructions,
          paymentUrl: m.paymentUrl,
        })),
      });

      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'billing_remind',
        targetType: 'device',
        targetId: id,
        detail: `Recordatorio de pago enviado para ${device.name} (${deliveries.length} webhooks)`,
        ipAddress: req.ip,
      });

      res.json({ ok: true, lastReminderAt: nowIso, webhooksTriggered: deliveries.length });
    })
  );

  // =========================================================================
  // MEDIOS DE PAGO (Nequi, Daviplata, Bancolombia, PSE, Efectivo, etc.)
  // =========================================================================
  router.get(
    '/admin/payment-methods',
    asyncHandler(async (_req, res) => {
      const rows = await db.all<PaymentMethodRow>(
        'SELECT * FROM payment_methods ORDER BY sort_order ASC, id ASC'
      );
      res.json(rows.map(toPaymentMethodDTO));
    })
  );

  router.post(
    '/admin/payment-methods',
    asyncHandler(async (req, res) => {
      const parsed = paymentMethodSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      const nowIso = new Date().toISOString();
      const inserted = await db.run(
        `INSERT INTO payment_methods (
          name, type, account_holder, account_number, instructions, payment_url, enabled, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.data.name.trim(),
          parsed.data.type,
          parsed.data.accountHolder ?? null,
          parsed.data.accountNumber ?? null,
          parsed.data.instructions ?? null,
          parsed.data.paymentUrl ?? null,
          parsed.data.enabled === false ? 0 : 1,
          parsed.data.sortOrder ?? 10,
          nowIso,
        ]
      );
      const row = (await db.get<PaymentMethodRow>('SELECT * FROM payment_methods WHERE id = ?', [
        inserted.lastInsertId,
      ]))!;
      res.status(201).json(toPaymentMethodDTO(row));
    })
  );

  router.put(
    '/admin/payment-methods/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<PaymentMethodRow>('SELECT * FROM payment_methods WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Medio de pago no encontrado.' });
        return;
      }
      const parsed = paymentMethodSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      await db.run(
        `UPDATE payment_methods SET
           name = ?, type = ?, account_holder = ?, account_number = ?,
           instructions = ?, payment_url = ?, enabled = ?, sort_order = ?
         WHERE id = ?`,
        [
          parsed.data.name?.trim() ?? existing.name,
          parsed.data.type ?? existing.type,
          parsed.data.accountHolder !== undefined ? parsed.data.accountHolder : existing.account_holder,
          parsed.data.accountNumber !== undefined ? parsed.data.accountNumber : existing.account_number,
          parsed.data.instructions !== undefined ? parsed.data.instructions : existing.instructions,
          parsed.data.paymentUrl !== undefined ? parsed.data.paymentUrl : existing.payment_url,
          parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
          parsed.data.sortOrder ?? existing.sort_order,
          id,
        ]
      );
      const row = (await db.get<PaymentMethodRow>('SELECT * FROM payment_methods WHERE id = ?', [id]))!;
      res.json(toPaymentMethodDTO(row));
    })
  );

  router.delete(
    '/admin/payment-methods/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<PaymentMethodRow>('SELECT * FROM payment_methods WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Medio de pago no encontrado.' });
        return;
      }
      await db.run('DELETE FROM payment_methods WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // =========================================================================
  // PAGOS / RECAUDO MENSUAL
  // =========================================================================
  router.get(
    '/admin/payments',
    asyncHandler(async (req, res) => {
      const month =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : null;
      const rows = month
        ? await db.all<BillingPaymentRow>(
            'SELECT * FROM billing_payments WHERE billing_month = ? ORDER BY paid_at DESC, id DESC',
            [month]
          )
        : await db.all<BillingPaymentRow>(
            'SELECT * FROM billing_payments ORDER BY paid_at DESC, id DESC LIMIT 200'
          );
      res.json(rows.map(toBillingPaymentDTO));
    })
  );

  router.post(
    '/admin/payments',
    asyncHandler(async (req, res) => {
      const parsed = createPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos de pago inválidos', details: parsed.error.flatten() });
        return;
      }
      const device = parsed.data.deviceId ? await getJoinedDevice(db, parsed.data.deviceId) : null;
      if (parsed.data.deviceId && !device) {
        res.status(404).json({ error: 'Dispositivo no encontrado.' });
        return;
      }
      let methodName = parsed.data.paymentMethodName ?? null;
      if (parsed.data.paymentMethodId) {
        const pm = await db.get<PaymentMethodRow>('SELECT * FROM payment_methods WHERE id = ?', [
          parsed.data.paymentMethodId,
        ]);
        if (pm) methodName = pm.name;
      }
      const paidAt = parsed.data.paidAt || new Date().toISOString();
      const billingMonth = parsed.data.billingMonth || paidAt.slice(0, 7);

      const result = await recordPaymentAndActivate({
        db,
        traccarClient,
        alarmEngine,
        wsHub,
        webhookDispatcher,
        device: device ?? null,
        amount: parsed.data.amount,
        currency: parsed.data.currency || env.BILLING_CURRENCY,
        paymentMethodId: parsed.data.paymentMethodId ?? null,
        paymentMethodName: methodName,
        billingMonth,
        reference: parsed.data.reference ?? null,
        notes: parsed.data.notes ?? null,
        paidAt,
        extendDays: parsed.data.extendDays ?? 30,
        unlockEngine: parsed.data.unlockEngine ?? true,
        recordedByName: req.user!.name,
        source: 'admin',
      });

      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'payment_record',
        targetType: 'device',
        targetId: device?.id ?? null,
        detail: `Pago $${parsed.data.amount} ${parsed.data.currency || env.BILLING_CURRENCY}${
          device ? ` para ${device.name}` : ''
        }`,
        ipAddress: req.ip,
      });

      res.status(201).json(result);
    })
  );

  router.delete(
    '/admin/payments/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<BillingPaymentRow>('SELECT * FROM billing_payments WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Pago no encontrado.' });
        return;
      }
      await db.run('DELETE FROM billing_payments WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // =========================================================================
  // GASTOS OPERATIVOS (SIMs, Servidor, Equipos GPS, Publicidad, etc.)
  // =========================================================================
  router.get(
    '/admin/expenses',
    asyncHandler(async (req, res) => {
      const month =
        typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : null;
      const rows = month
        ? await db.all<BillingExpenseRow>(
            'SELECT * FROM billing_expenses WHERE expense_month = ? ORDER BY expense_date DESC, id DESC',
            [month]
          )
        : await db.all<BillingExpenseRow>(
            'SELECT * FROM billing_expenses ORDER BY expense_date DESC, id DESC LIMIT 200'
          );
      res.json(rows.map(toBillingExpenseDTO));
    })
  );

  router.post(
    '/admin/expenses',
    asyncHandler(async (req, res) => {
      const parsed = expenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos de gasto inválidos', details: parsed.error.flatten() });
        return;
      }
      const expenseDate = parsed.data.expenseDate || new Date().toISOString().slice(0, 10);
      const expenseMonth = expenseDate.slice(0, 7);
      const nowIso = new Date().toISOString();
      const inserted = await db.run(
        `INSERT INTO billing_expenses (
          category, description, amount, currency, expense_date, expense_month, notes, created_by_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.data.category.trim(),
          parsed.data.description.trim(),
          parsed.data.amount,
          parsed.data.currency || env.BILLING_CURRENCY,
          expenseDate,
          expenseMonth,
          parsed.data.notes ?? null,
          req.user!.name,
          nowIso,
        ]
      );
      const row = (await db.get<BillingExpenseRow>('SELECT * FROM billing_expenses WHERE id = ?', [
        inserted.lastInsertId,
      ]))!;
      res.status(201).json(toBillingExpenseDTO(row));
    })
  );

  router.put(
    '/admin/expenses/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<BillingExpenseRow>('SELECT * FROM billing_expenses WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Gasto no encontrado.' });
        return;
      }
      const parsed = expenseSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      const nextDate = parsed.data.expenseDate ?? existing.expense_date;
      await db.run(
        `UPDATE billing_expenses SET
           category = ?, description = ?, amount = ?, currency = ?,
           expense_date = ?, expense_month = ?, notes = ?
         WHERE id = ?`,
        [
          parsed.data.category?.trim() ?? existing.category,
          parsed.data.description?.trim() ?? existing.description,
          parsed.data.amount ?? existing.amount,
          parsed.data.currency ?? existing.currency,
          nextDate,
          nextDate.slice(0, 7),
          parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
          id,
        ]
      );
      const row = (await db.get<BillingExpenseRow>('SELECT * FROM billing_expenses WHERE id = ?', [id]))!;
      res.json(toBillingExpenseDTO(row));
    })
  );

  router.delete(
    '/admin/expenses/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<BillingExpenseRow>('SELECT * FROM billing_expenses WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Gasto no encontrado.' });
        return;
      }
      await db.run('DELETE FROM billing_expenses WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  // =========================================================================
  // WEBHOOKS SALIENTES PROGRAMABLES PARA n8n / Make / WhatsApp API
  // =========================================================================
  router.get(
    '/admin/webhooks',
    asyncHandler(async (_req, res) => {
      const rows = await db.all<WebhookSubscriptionRow>(
        'SELECT * FROM webhook_subscriptions ORDER BY id DESC'
      );
      res.json(rows.map(toWebhookSubscriptionDTO));
    })
  );

  router.post(
    '/admin/webhooks',
    asyncHandler(async (req, res) => {
      const parsed = webhookSubSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos de webhook inválidos', details: parsed.error.flatten() });
        return;
      }
      const nowIso = new Date().toISOString();
      const inserted = await db.run(
        `INSERT INTO webhook_subscriptions (
          name, url, secret, events_json, custom_headers_json, enabled, auto_remind_days_before, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          parsed.data.name.trim(),
          parsed.data.url.trim(),
          parsed.data.secret?.trim() || null,
          JSON.stringify(parsed.data.events),
          parsed.data.customHeaders ? JSON.stringify(parsed.data.customHeaders) : null,
          parsed.data.enabled === false ? 0 : 1,
          parsed.data.autoRemindDaysBefore ?? 3,
          nowIso,
          nowIso,
        ]
      );
      const row = (await db.get<WebhookSubscriptionRow>(
        'SELECT * FROM webhook_subscriptions WHERE id = ?',
        [inserted.lastInsertId]
      ))!;
      res.status(201).json(toWebhookSubscriptionDTO(row));
    })
  );

  router.put(
    '/admin/webhooks/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<WebhookSubscriptionRow>(
        'SELECT * FROM webhook_subscriptions WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Webhook no encontrado.' });
        return;
      }
      const parsed = webhookSubSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }
      const nowIso = new Date().toISOString();
      const nextSecret =
        parsed.data.secret !== undefined ? parsed.data.secret?.trim() || null : existing.secret;
      await db.run(
        `UPDATE webhook_subscriptions SET
           name = ?, url = ?, secret = ?, events_json = ?, custom_headers_json = ?,
           enabled = ?, auto_remind_days_before = ?, updated_at = ?
         WHERE id = ?`,
        [
          parsed.data.name?.trim() ?? existing.name,
          parsed.data.url?.trim() ?? existing.url,
          nextSecret,
          parsed.data.events ? JSON.stringify(parsed.data.events) : existing.events_json,
          parsed.data.customHeaders !== undefined
            ? JSON.stringify(parsed.data.customHeaders)
            : existing.custom_headers_json,
          parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
          parsed.data.autoRemindDaysBefore ?? existing.auto_remind_days_before,
          nowIso,
          id,
        ]
      );
      const row = (await db.get<WebhookSubscriptionRow>(
        'SELECT * FROM webhook_subscriptions WHERE id = ?',
        [id]
      ))!;
      res.json(toWebhookSubscriptionDTO(row));
    })
  );

  router.delete(
    '/admin/webhooks/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await db.get<WebhookSubscriptionRow>(
        'SELECT * FROM webhook_subscriptions WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Webhook no encontrado.' });
        return;
      }
      await db.run('DELETE FROM webhook_subscriptions WHERE id = ?', [id]);
      res.status(204).send();
    })
  );

  router.post(
    '/admin/webhooks/:id/test',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const delivery = await webhookDispatcher.sendTest(id);
      if (!delivery) {
        res.status(404).json({ error: 'Webhook no encontrado.' });
        return;
      }
      res.json(delivery);
    })
  );

  router.get(
    '/admin/webhooks/deliveries',
    asyncHandler(async (req, res) => {
      const rawLimit = Number(req.query.limit || 40);
      const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 40;
      const rows = await db.all<WebhookDeliveryRow>(
        'SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT ?',
        [limit]
      );
      res.json(rows.map(toWebhookDeliveryDTO));
    })
  );

  // Ejecutar revisión manual de vencimientos, bloqueos y recordatorios
  router.post(
    '/admin/run-check',
    asyncHandler(async (_req, res) => {
      const result = await billingScheduler.evaluateBilling(new Date());
      res.json(result);
    })
  );

  return router;
}

// =========================================================================
// WEBHOOK ENTRANTE PARA n8n -> Confirmar pago automáticamente desde WhatsApp/PSE
// =========================================================================
export function createN8nInboundRouter(
  db: AppDatabase,
  traccarClient: TraccarClient,
  alarmEngine: AlarmEngine,
  wsHub: WsHub,
  webhookDispatcher: WebhookDispatcher,
  overrideSecret?: string
): Router {
  const router = Router();

  const inboundPaymentSchema = z.object({
    deviceId: z.number().int().positive().optional(),
    uniqueId: z.string().min(4).max(64).optional(),
    plate: z.string().min(2).max(24).optional(),
    amount: z.number().positive(),
    currency: z.string().max(10).optional(),
    paymentMethodName: z.string().max(80).optional(),
    reference: z.string().max(120).optional(),
    notes: z.string().max(500).optional(),
    extendDays: z.number().int().min(0).max(3650).optional(),
    unlockEngine: z.boolean().optional(),
  });

  router.post(
    '/payment',
    asyncHandler(async (req, res) => {
      const configuredSecret =
        overrideSecret !== undefined
          ? overrideSecret
          : env.N8N_WEBHOOK_SECRET || env.TRACCAR_WEBHOOK_SECRET;

      if (!configuredSecret) {
        res.status(503).json({
          error:
            'Configura N8N_WEBHOOK_SECRET (o TRACCAR_WEBHOOK_SECRET) en el backend para habilitar pagos entrantes desde n8n.',
        });
        return;
      }

      const provided =
        String(req.header('x-webhook-secret') || req.query.secret || '').trim();
      if (provided !== configuredSecret) {
        res.status(401).json({ error: 'Secreto de webhook inválido.' });
        return;
      }

      const parsed = inboundPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Payload inválido', details: parsed.error.flatten() });
        return;
      }

      let device: BillingDeviceJoinRow | undefined;
      if (parsed.data.deviceId) {
        device = await getJoinedDevice(db, parsed.data.deviceId);
      } else if (parsed.data.uniqueId) {
        const found = await db.get<{ id: number }>(
          'SELECT id FROM devices WHERE unique_id = ?',
          [parsed.data.uniqueId.trim()]
        );
        if (found) device = await getJoinedDevice(db, found.id);
      } else if (parsed.data.plate) {
        const found = await db.get<{ id: number }>(
          'SELECT id FROM devices WHERE lower(plate) = ?',
          [parsed.data.plate.trim().toLowerCase()]
        );
        if (found) device = await getJoinedDevice(db, found.id);
      }

      if (!device) {
        res.status(404).json({ error: 'No se encontró el vehículo (envía deviceId, uniqueId o plate).' });
        return;
      }

      const paidAt = new Date().toISOString();
      const result = await recordPaymentAndActivate({
        db,
        traccarClient,
        alarmEngine,
        wsHub,
        webhookDispatcher,
        device,
        amount: parsed.data.amount,
        currency: parsed.data.currency || env.BILLING_CURRENCY,
        paymentMethodId: null,
        paymentMethodName: parsed.data.paymentMethodName || 'n8n Automático',
        billingMonth: paidAt.slice(0, 7),
        reference: parsed.data.reference ?? null,
        notes: parsed.data.notes ?? 'Registrado automáticamente vía webhook n8n',
        paidAt,
        extendDays: parsed.data.extendDays ?? 30,
        unlockEngine: parsed.data.unlockEngine ?? true,
        recordedByName: 'n8n Webhook',
        source: 'n8n',
      });

      res.status(201).json({ ok: true, ...result });
    })
  );

  return router;
}
