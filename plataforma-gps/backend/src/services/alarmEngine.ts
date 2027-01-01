import { AppDatabase } from '../db/database';
import {
  AlarmRuleRow,
  AlarmType,
  DeviceRow,
  NotificationRow,
  NotificationSeverity,
  toNotificationDTO,
} from '../types/models';
import { haversineDistanceMeters } from '../utils/geo';
import { TraccarClient } from './traccarClient';
import { WsHub } from './wsHub';

/**
 * Motor de alarmas y notificaciones en tiempo real.
 * Evalúa reglas por dispositivo cada vez que llega una nueva posición y también
 * ejecuta el bloqueo diferido seguro (pending_lock) cuando la moto baja de velocidad.
 */
export class AlarmEngine {
  constructor(
    private db: AppDatabase,
    private wsHub: WsHub,
    private traccarClient: TraccarClient
  ) {}

  async createNotification(params: {
    userId: number;
    deviceId: number;
    type: string;
    severity: NotificationSeverity;
    title: string;
    message: string;
    lat?: number | null;
    lng?: number | null;
  }) {
    const isoNow = new Date().toISOString();
    const res = await this.db.run(
      `INSERT INTO notifications (user_id, device_id, type, severity, title, message, lat, lng, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        params.userId,
        params.deviceId,
        params.type,
        params.severity,
        params.title,
        params.message,
        params.lat ?? null,
        params.lng ?? null,
        isoNow,
      ]
    );

    const row = await this.db.get<NotificationRow>(
      `SELECT n.*, d.name AS device_name
       FROM notifications n
       LEFT JOIN devices d ON d.id = n.device_id
       WHERE n.id = ?`,
      [res.lastInsertId]
    );

    if (row) {
      const dto = toNotificationDTO(row);
      this.wsHub.broadcastToDeviceSubscribers(params.userId, 'notification_new', dto);
      return dto;
    }
    return null;
  }

  async evaluatePosition(params: {
    device: DeviceRow;
    lat: number;
    lng: number;
    speedKmh: number;
    battery: number;
    ignition: boolean;
    prevIgnition: boolean;
  }) {
    const { device, lat, lng, speedKmh, battery, ignition, prevIgnition } = params;
    const createdNotifications = [];

    // 1. Verificar bloqueo diferido seguro por horario (si estaba esperando que bajara velocidad)
    if (device.pending_lock === 1) {
      const activeSchedule = await this.db.get<{ safe_max_speed_kmh: number }>(
        `SELECT safe_max_speed_kmh FROM lock_schedules
         WHERE device_id = ? AND enabled = 1
         ORDER BY safe_max_speed_kmh ASC LIMIT 1`,
        [device.id]
      );
      const safeLimit = activeSchedule?.safe_max_speed_kmh ?? 10;

      if (speedKmh <= safeLimit) {
        const dispatch = await this.traccarClient.sendEngineCommand(
          device.traccar_device_id,
          'engineStop'
        );
        const nowIso = new Date().toISOString();
        await this.db.run(
          `UPDATE devices SET engine_locked = 1, pending_lock = 0, last_update = ? WHERE id = ?`,
          [nowIso, device.id]
        );
        await this.db.run(
          `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
           VALUES (?, NULL, 'engineStop', 'schedule', ?, ?, ?)`,
          [
            device.id,
            dispatch.status,
            `Bloqueo diferido ejecutado de forma segura a ${speedKmh} km/h. ${dispatch.detail}`,
            nowIso,
          ]
        );
        const notif = await this.createNotification({
          userId: device.owner_id,
          deviceId: device.id,
          type: 'schedule_lock_executed',
          severity: 'warning',
          title: `Bloqueo seguro ejecutado — ${device.name}`,
          message: `La moto redujo velocidad a ${speedKmh} km/h (≤ ${safeLimit} km/h) y el motor fue bloqueado automáticamente.`,
          lat,
          lng,
        });
        if (notif) createdNotifications.push(notif);
      }
    }

    // 2. Evaluar reglas de alarma habilitadas para el dispositivo
    const rules = await this.db.all<AlarmRuleRow>(
      `SELECT * FROM alarm_rules WHERE device_id = ? AND enabled = 1`,
      [device.id]
    );

    for (const rule of rules) {
      if (rule.type === 'overspeed') {
        const limit = rule.threshold_value ?? device.speed_limit_kmh;
        if (speedKmh > limit) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'overspeed',
            severity: 'warning',
            title: `Exceso de velocidad — ${device.name}`,
            message: `Velocidad actual ${speedKmh} km/h supera el límite configurado de ${limit} km/h.`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'unauthorized_movement') {
        if (device.engine_locked === 1 && speedKmh >= 5) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'unauthorized_movement',
            severity: 'critical',
            title: `¡Movimiento no autorizado! — ${device.name}`,
            message: `Alerta crítica: la moto está marcada como bloqueada pero registra movimiento a ${speedKmh} km/h.`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'geofence_exit') {
        if (
          device.geofence_lat !== null &&
          device.geofence_lng !== null &&
          device.geofence_radius_m !== null
        ) {
          const radius = rule.threshold_value ?? device.geofence_radius_m;
          const dist = haversineDistanceMeters(lat, lng, device.geofence_lat, device.geofence_lng);
          if (dist > radius) {
            const notif = await this.createNotification({
              userId: device.owner_id,
              deviceId: device.id,
              type: 'geofence_exit',
              severity: 'warning',
              title: `Salida de geocerca — ${device.name}`,
              message: `La moto salió del perímetro permitido (${Math.round(dist)} m > ${Math.round(radius)} m).`,
              lat,
              lng,
            });
            if (notif) createdNotifications.push(notif);
          }
        }
      }

      if (rule.type === 'low_battery') {
        const minBatt = rule.threshold_value ?? 20;
        if (battery <= minBatt) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'low_battery',
            severity: 'warning',
            title: `Batería baja — ${device.name}`,
            message: `La batería del rastreador GPS está en ${battery}% (umbral: ${minBatt}%).`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'ignition_on') {
        if (!prevIgnition && ignition) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'ignition_on',
            severity: 'info',
            title: `Encendido detectado — ${device.name}`,
            message: `La moto ha encendido el contacto/ignición.`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }
    }

    return createdNotifications;
  }

  /** Dispara manualmente cualquier tipo de alarma (útil para tests y botón SOS). */
  async triggerManualAlarm(device: DeviceRow, type: AlarmType, customMessage?: string) {
    const meta: Record<AlarmType, { severity: NotificationSeverity; title: string; message: string }> = {
      sos: {
        severity: 'critical',
        title: `¡Alerta SOS activada! — ${device.name}`,
        message: 'El botón de pánico SOS fue presionado. Revisa la ubicación inmediatamente.',
      },
      power_cut: {
        severity: 'critical',
        title: `Corte de alimentación — ${device.name}`,
        message: 'Se detectó desconexión de la batería principal de la moto.',
      },
      unauthorized_movement: {
        severity: 'critical',
        title: `¡Movimiento no autorizado! — ${device.name}`,
        message: 'La moto se está desplazando sin autorización.',
      },
      overspeed: {
        severity: 'warning',
        title: `Exceso de velocidad — ${device.name}`,
        message: `La moto superó el límite de ${device.speed_limit_kmh} km/h.`,
      },
      geofence_exit: {
        severity: 'warning',
        title: `Salida de geocerca — ${device.name}`,
        message: 'La moto abandonó su zona segura configurada.',
      },
      low_battery: {
        severity: 'warning',
        title: `Batería baja — ${device.name}`,
        message: 'El GPS reporta batería interna por debajo del nivel seguro.',
      },
      ignition_on: {
        severity: 'info',
        title: `Encendido detectado — ${device.name}`,
        message: 'La moto encendió el motor.',
      },
    };

    const info = meta[type];
    return this.createNotification({
      userId: device.owner_id,
      deviceId: device.id,
      type,
      severity: info.severity,
      title: info.title,
      message: customMessage || info.message,
      lat: device.last_lat,
      lng: device.last_lng,
    });
  }
}
