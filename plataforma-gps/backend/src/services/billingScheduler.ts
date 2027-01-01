import { env } from '../config/env';
import { AppDatabase } from '../db/database';
import {
  DeviceRow,
  PaymentMethodRow,
  toDeviceDTO,
  toPaymentMethodDTO,
} from '../types/models';
import { AlarmEngine } from './alarmEngine';
import { TraccarClient } from './traccarClient';
import { WebhookDispatcher } from './webhookDispatcher';
import { WsHub } from './wsHub';

export interface BillingCheckResult {
  checkedDevices: number;
  remindersSent: number;
  markedOverdue: number;
  lockedDevices: number;
}

interface BillingDeviceJoinRow extends DeviceRow {
  owner_phone?: string | null;
}

/**
 * Evaluador periódico de cobranza y vencimientos:
 *  - Envía recordatorios preventivos (`billing.reminder`) antes del corte (una vez al día).
 *  - Marca dispositivos vencidos como `overdue`, aplica la política configurada (`lock_and_hide`
 *    respetando la seguridad vial de velocidad > 20 km/h) y dispara webhooks `billing.overdue` /
 *    `billing.device_suspended` listos para n8n / WhatsApp.
 */
export class BillingScheduler {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private db: AppDatabase,
    private traccarClient: TraccarClient,
    private alarmEngine: AlarmEngine,
    private wsHub: WsHub,
    private webhookDispatcher: WebhookDispatcher
  ) {}

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateBilling(new Date());
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async evaluateBilling(referenceDate: Date = new Date()): Promise<BillingCheckResult> {
    const nowIso = referenceDate.toISOString();
    const todayStr = nowIso.slice(0, 10);

    const maxSubRow = await this.db.get<{ max_days: number }>(
      `SELECT MAX(auto_remind_days_before) AS max_days FROM webhook_subscriptions WHERE enabled = 1`
    );
    const remindDays = Math.max(0, Number(maxSubRow?.max_days ?? 3));

    const methodsRows = await this.db.all<PaymentMethodRow>(
      `SELECT * FROM payment_methods WHERE enabled = 1 ORDER BY sort_order ASC, id ASC`
    );
    const paymentMethods = methodsRows.map(toPaymentMethodDTO);

    const devices = await this.db.all<BillingDeviceJoinRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, c.name AS company_name
       FROM devices d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN companies c ON c.id = d.company_id
       WHERE d.expires_at IS NOT NULL`
    );

    let remindersSent = 0;
    let markedOverdue = 0;
    let lockedDevices = 0;

    for (const d of devices) {
      if (d.billing_status === 'exempt') continue;
      const expMs = Date.parse(d.expires_at!);
      if (!Number.isFinite(expMs)) continue;

      const diffMs = expMs - referenceDate.getTime();
      const daysLeft = Math.ceil(diffMs / 86_400_000);
      const amount = Number(d.monthly_fee ?? 0);

      // 1. Dispositivo vencido -> pasar a mora y aplicar política
      if (diffMs < 0 && d.billing_status !== 'overdue') {
        await this.db.run(
          `UPDATE devices SET billing_status = 'overdue', last_reminder_at = ? WHERE id = ?`,
          [nowIso, d.id]
        );
        markedOverdue += 1;

        const action = d.billing_action || 'warn_only';
        let engineAction: 'none' | 'locked' | 'pending_stop' = 'none';

        if (action === 'lock_and_hide' && d.engine_locked !== 1) {
          if (d.last_speed_kmh > 20) {
            await this.db.run('UPDATE devices SET pending_lock = 1 WHERE id = ?', [d.id]);
            engineAction = 'pending_stop';
            await this.db.run(
              `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
               VALUES (?, NULL, 'engineStop', 'alarm', 'pending_stop', ?, ?)`,
              [
                d.id,
                `Corte por mora puesto en espera de seguridad (${d.last_speed_kmh} km/h > 20 km/h).`,
                nowIso,
              ]
            );
          } else {
            const dispatch = await this.traccarClient.sendEngineCommand(
              d.traccar_device_id,
              'engineStop'
            );
            await this.db.run(
              'UPDATE devices SET engine_locked = 1, pending_lock = 0, last_ignition = 0 WHERE id = ?',
              [d.id]
            );
            engineAction = 'locked';
            lockedDevices += 1;
            await this.db.run(
              `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
               VALUES (?, NULL, 'engineStop', 'alarm', ?, ?, ?)`,
              [d.id, dispatch.status, `Corte automático por mora de pago. ${dispatch.detail}`, nowIso]
            );
          }
        }

        const methodSummary =
          paymentMethods.length > 0
            ? `Medios de pago: ${paymentMethods.map((m) => `${m.name}${m.accountNumber ? ` (${m.accountNumber})` : ''}`).join(', ')}.`
            : 'Consulta los medios de pago en la app.';

        const title = `Pago vencido — ${d.name}${d.plate ? ` (${d.plate})` : ''}`;
        const message = `${
          d.billing_note ? `${d.billing_note} ` : ''
        }Tu suscripción venció${amount > 0 ? ` (valor: $${amount.toLocaleString('es-CO')} ${env.BILLING_CURRENCY})` : ''}. ${methodSummary}`;

        await this.alarmEngine.createNotification({
          userId: d.owner_id,
          deviceId: d.id,
          type: 'billing_overdue',
          severity: action === 'lock_and_hide' || action === 'hide_tracking' ? 'critical' : 'warning',
          title,
          message,
          lat: d.last_lat,
          lng: d.last_lng,
        });

        const updatedRow = await this.db.get<BillingDeviceJoinRow>(
          `SELECT d.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, c.name AS company_name
           FROM devices d
           JOIN users u ON u.id = d.owner_id
           LEFT JOIN companies c ON c.id = d.company_id
           WHERE d.id = ?`,
          [d.id]
        );
        if (updatedRow) {
          this.wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', toDeviceDTO(updatedRow));
        }

        const webhookData = {
          deviceId: d.id,
          uniqueId: d.unique_id,
          deviceName: d.name,
          plate: d.plate,
          clientId: d.owner_id,
          clientName: d.owner_name,
          clientEmail: d.owner_email,
          clientPhone: d.owner_phone ?? null,
          companyName: d.company_name ?? null,
          planName: d.plan_name ?? null,
          amount,
          currency: env.BILLING_CURRENCY,
          expiresAt: d.expires_at,
          daysLeft,
          billingAction: action,
          billingNote: d.billing_note ?? null,
          engineAction,
          paymentMethods: paymentMethods.map((m) => ({
            name: m.name,
            type: m.type,
            accountHolder: m.accountHolder,
            accountNumber: m.accountNumber,
            paymentUrl: m.paymentUrl,
          })),
        };
        await this.webhookDispatcher.emit('billing.overdue', webhookData);
        if (action === 'hide_tracking' || action === 'lock_and_hide') {
          await this.webhookDispatcher.emit('billing.device_suspended', webhookData);
        }
        continue;
      }

      // 2. Recordatorio preventivo antes del vencimiento (máximo 1 vez por día)
      const alreadyRemindedToday = Boolean(d.last_reminder_at && d.last_reminder_at.startsWith(todayStr));
      if (daysLeft >= 0 && daysLeft <= remindDays && d.billing_status !== 'overdue' && !alreadyRemindedToday) {
        if (d.billing_status === 'paid' && daysLeft <= remindDays) {
          await this.db.run(
            `UPDATE devices SET billing_status = 'pending', last_reminder_at = ? WHERE id = ?`,
            [nowIso, d.id]
          );
        } else {
          await this.db.run(`UPDATE devices SET last_reminder_at = ? WHERE id = ?`, [nowIso, d.id]);
        }

        const methodSummary =
          paymentMethods.length > 0
            ? `Medios de pago: ${paymentMethods.map((m) => m.name).join(', ')}.`
            : '';

        await this.alarmEngine.createNotification({
          userId: d.owner_id,
          deviceId: d.id,
          type: 'billing_reminder',
          severity: 'warning',
          title: `Recordatorio de pago (${daysLeft === 0 ? 'vence hoy' : `vence en ${daysLeft}d`}) — ${d.name}`,
          message: `Tu mensualidad está próxima a vencer${amount > 0 ? `: $${amount.toLocaleString('es-CO')} ${env.BILLING_CURRENCY}` : ''}. ${methodSummary}`,
          lat: d.last_lat,
          lng: d.last_lng,
        });

        await this.webhookDispatcher.emit('billing.reminder', {
          deviceId: d.id,
          uniqueId: d.unique_id,
          deviceName: d.name,
          plate: d.plate,
          clientId: d.owner_id,
          clientName: d.owner_name,
          clientEmail: d.owner_email,
          clientPhone: d.owner_phone ?? null,
          amount,
          currency: env.BILLING_CURRENCY,
          expiresAt: d.expires_at,
          daysLeft,
          billingNote: d.billing_note ?? null,
          paymentMethods: paymentMethods.map((m) => ({
            name: m.name,
            type: m.type,
            accountHolder: m.accountHolder,
            accountNumber: m.accountNumber,
            paymentUrl: m.paymentUrl,
          })),
        });
        remindersSent += 1;
      }
    }

    return {
      checkedDevices: devices.length,
      remindersSent,
      markedOverdue,
      lockedDevices,
    };
  }
}
