import { AppDatabase } from '../db/database';
import { DayOfWeek, DeviceRow, LockScheduleRow, toDeviceDTO } from '../types/models';
import { AlarmEngine } from './alarmEngine';
import { TraccarClient } from './traccarClient';
import { WsHub } from './wsHub';

export interface SchedulerActionResult {
  scheduleId: number;
  deviceId: number;
  deviceName: string;
  action: 'locked' | 'pending_lock' | 'unlocked';
  detail: string;
}

const WEEKDAY_MAP: Record<string, DayOfWeek> = {
  Mon: 'MON',
  Tue: 'TUE',
  Wed: 'WED',
  Thu: 'THU',
  Fri: 'FRI',
  Sat: 'SAT',
  Sun: 'SUN',
};

function getLocalClock(date: Date, timeZone: string): { dateStr: string; timeStr: string; day: DayOfWeek } {
  const safeTz = timeZone || 'America/Bogota';
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
  }

  const parts = formatter.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? '00' : hourRaw.padStart(2, '0');
  const minute = get('minute').padStart(2, '0');
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const day = WEEKDAY_MAP[get('weekday')] || 'MON';
  return { dateStr, timeStr: `${hour}:${minute}`, day };
}

/**
 * Programador de bloqueo y desbloqueo automático por horario.
 * Regla de seguridad vial integrada:
 *  - Si a la hora de bloqueo la moto está detenida o <= safe_max_speed_kmh -> corta motor al instante.
 *  - Si va más rápido -> activa `pending_lock = 1` y espera a que reduzca velocidad antes de cortar.
 */
export class LockScheduler {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private db: AppDatabase,
    private traccarClient: TraccarClient,
    private alarmEngine: AlarmEngine,
    private wsHub: WsHub
  ) {}

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.evaluateSchedules(new Date());
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async evaluateSchedules(referenceDate: Date = new Date()): Promise<SchedulerActionResult[]> {
    const schedules = await this.db.all<LockScheduleRow>(
      `SELECT * FROM lock_schedules WHERE enabled = 1`
    );
    const actions: SchedulerActionResult[] = [];
    const nowIso = referenceDate.toISOString();

    for (const schedule of schedules) {
      const clock = getLocalClock(referenceDate, schedule.timezone);
      let days: DayOfWeek[] = [];
      try {
        days = JSON.parse(schedule.days_of_week) as DayOfWeek[];
      } catch {
        continue;
      }
      if (!days.includes(clock.day)) continue;

      const device = await this.db.get<DeviceRow>(
        `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
         FROM devices d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN companies c ON c.id = d.company_id
         WHERE d.id = ?`,
        [schedule.device_id]
      );
      if (!device) continue;

      // 1. Evaluar hora de BLOQUEO programado
      if (schedule.lock_time === clock.timeStr && schedule.last_lock_run_date !== clock.dateStr) {
        if (device.last_speed_kmh > schedule.safe_max_speed_kmh) {
          // Seguridad vial: no cortar motor a alta velocidad
          await this.db.run(`UPDATE devices SET pending_lock = 1 WHERE id = ?`, [device.id]);
          await this.db.run(
            `UPDATE lock_schedules SET last_lock_run_date = ? WHERE id = ?`,
            [clock.dateStr, schedule.id]
          );
          const detail = `Bloqueo "${schedule.name}" en espera: velocidad actual ${device.last_speed_kmh} km/h > límite seguro ${schedule.safe_max_speed_kmh} km/h.`;
          await this.db.run(
            `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
             VALUES (?, NULL, 'engineStop', 'schedule', 'pending_stop', ?, ?)`,
            [device.id, detail, nowIso]
          );
          await this.alarmEngine.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'schedule_lock_pending',
            severity: 'warning',
            title: `Bloqueo programado en espera — ${device.name}`,
            message: detail,
            lat: device.last_lat,
            lng: device.last_lng,
          });
          const updated = await this.db.get<DeviceRow>(
            `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
             FROM devices d
             JOIN users u ON u.id = d.owner_id
             LEFT JOIN companies c ON c.id = d.company_id
             WHERE d.id = ?`,
            [device.id]
          );
          if (updated) {
            this.wsHub.broadcastToDeviceSubscribers(device.owner_id, 'device_update', toDeviceDTO(updated));
          }
          actions.push({
            scheduleId: schedule.id,
            deviceId: device.id,
            deviceName: device.name,
            action: 'pending_lock',
            detail,
          });
        } else {
          // Velocidad segura -> ejecutar corte inmediato
          const dispatch = await this.traccarClient.sendEngineCommand(
            device.traccar_device_id,
            'engineStop'
          );
          await this.db.run(
            `UPDATE devices SET engine_locked = 1, pending_lock = 0 WHERE id = ?`,
            [device.id]
          );
          await this.db.run(
            `UPDATE lock_schedules SET last_lock_run_date = ? WHERE id = ?`,
            [clock.dateStr, schedule.id]
          );
          const detail = `Bloqueo programado "${schedule.name}" ejecutado a las ${clock.timeStr}. ${dispatch.detail}`;
          await this.db.run(
            `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
             VALUES (?, NULL, 'engineStop', 'schedule', ?, ?, ?)`,
            [device.id, dispatch.status, detail, nowIso]
          );
          await this.alarmEngine.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'schedule_lock_executed',
            severity: 'warning',
            title: `Bloqueo automático activado — ${device.name}`,
            message: detail,
            lat: device.last_lat,
            lng: device.last_lng,
          });
          const updated = await this.db.get<DeviceRow>(
            `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
             FROM devices d
             JOIN users u ON u.id = d.owner_id
             LEFT JOIN companies c ON c.id = d.company_id
             WHERE d.id = ?`,
            [device.id]
          );
          if (updated) {
            this.wsHub.broadcastToDeviceSubscribers(device.owner_id, 'device_update', toDeviceDTO(updated));
          }
          actions.push({
            scheduleId: schedule.id,
            deviceId: device.id,
            deviceName: device.name,
            action: 'locked',
            detail,
          });
        }
      }

      // 2. Evaluar hora de DESBLOQUEO programado
      if (
        schedule.unlock_time &&
        schedule.unlock_time === clock.timeStr &&
        schedule.last_unlock_run_date !== clock.dateStr
      ) {
        const dispatch = await this.traccarClient.sendEngineCommand(
          device.traccar_device_id,
          'engineResume'
        );
        await this.db.run(
          `UPDATE devices SET engine_locked = 0, pending_lock = 0 WHERE id = ?`,
          [device.id]
        );
        await this.db.run(
          `UPDATE lock_schedules SET last_unlock_run_date = ? WHERE id = ?`,
          [clock.dateStr, schedule.id]
        );
        const detail = `Desbloqueo programado "${schedule.name}" ejecutado a las ${clock.timeStr}. ${dispatch.detail}`;
        await this.db.run(
          `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
           VALUES (?, NULL, 'engineResume', 'schedule', ?, ?, ?)`,
          [device.id, dispatch.status, detail, nowIso]
        );
        await this.alarmEngine.createNotification({
          userId: device.owner_id,
          deviceId: device.id,
          type: 'schedule_unlock_executed',
          severity: 'info',
          title: `Desbloqueo automático — ${device.name}`,
          message: detail,
          lat: device.last_lat,
          lng: device.last_lng,
        });
        const updated = await this.db.get<DeviceRow>(
          `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
           FROM devices d
           JOIN users u ON u.id = d.owner_id
           LEFT JOIN companies c ON c.id = d.company_id
           WHERE d.id = ?`,
          [device.id]
        );
        if (updated) {
          this.wsHub.broadcastToDeviceSubscribers(device.owner_id, 'device_update', toDeviceDTO(updated));
        }
        actions.push({
          scheduleId: schedule.id,
          deviceId: device.id,
          deviceName: device.name,
          action: 'unlocked',
          detail,
        });
      }
    }

    return actions;
  }
}
