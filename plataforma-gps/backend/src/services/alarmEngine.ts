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
import { WebhookDispatcher } from './webhookDispatcher';
import { WsHub } from './wsHub';

/**
 * Motor de alarmas y notificaciones en tiempo real.
 * Evalúa reglas por dispositivo cada vez que llega una nueva posición y también
 * ejecuta el bloqueo diferido seguro (pending_lock) cuando la moto baja de velocidad.
 */
export class AlarmEngine {
  private onMovementCallback?: (params: {
    device: DeviceRow;
    speedKmh: number;
    ignition: boolean;
  }) => Promise<unknown>;

  constructor(
    private db: AppDatabase,
    private wsHub: WsHub,
    private traccarClient: TraccarClient,
    private webhookDispatcher?: WebhookDispatcher
  ) {}

  setMovementHook(
    cb: (params: { device: DeviceRow; speedKmh: number; ignition: boolean }) => Promise<unknown>
  ): void {
    this.onMovementCallback = cb;
  }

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
      if (params.severity === 'critical' && !params.type.startsWith('billing_')) {
        void this.webhookDispatcher?.emit('alarm.triggered', {
          notificationId: dto.id,
          deviceId: dto.deviceId,
          deviceName: dto.deviceName ?? null,
          type: dto.type,
          severity: dto.severity,
          title: dto.title,
          message: dto.message,
          lat: dto.lat,
          lng: dto.lng,
          createdAt: dto.createdAt,
        });
      }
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
    prevLat?: number | null;
    prevLng?: number | null;
    prevSpeedKmh?: number;
  }) {
    const {
      device,
      lat,
      lng,
      speedKmh,
      battery,
      ignition,
      prevIgnition,
      prevLat,
      prevLng,
      prevSpeedKmh,
    } = params;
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
      const labelPrefix = (fallback: string) =>
        rule.name && rule.name.trim() ? rule.name.trim() : fallback;

      if (rule.type === 'overspeed') {
        const limit = rule.threshold_value ?? device.speed_limit_kmh;
        if (speedKmh > limit) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'overspeed',
            severity: 'warning',
            title: `${labelPrefix('Exceso de velocidad')} — ${device.name}`,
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
            title: `${labelPrefix('¡Movimiento no autorizado!')} — ${device.name}`,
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
              title: `${labelPrefix('Salida de geocerca')} — ${device.name}`,
              message: `La moto salió del perímetro permitido (${Math.round(dist)} m > ${Math.round(radius)} m).`,
              lat,
              lng,
            });
            if (notif) createdNotifications.push(notif);
          }
        }
      }

      if (rule.type === 'geofence_enter') {
        if (
          device.geofence_lat !== null &&
          device.geofence_lng !== null &&
          device.geofence_radius_m !== null &&
          prevLat !== undefined &&
          prevLat !== null &&
          prevLng !== undefined &&
          prevLng !== null
        ) {
          const radius = rule.threshold_value ?? device.geofence_radius_m;
          const prevDist = haversineDistanceMeters(prevLat, prevLng, device.geofence_lat, device.geofence_lng);
          const dist = haversineDistanceMeters(lat, lng, device.geofence_lat, device.geofence_lng);
          if (prevDist > radius && dist <= radius) {
            const notif = await this.createNotification({
              userId: device.owner_id,
              deviceId: device.id,
              type: 'geofence_enter',
              severity: 'info',
              title: `${labelPrefix('Entrada a geocerca')} — ${device.name}`,
              message: `La moto ingresó al perímetro configurado (${Math.round(dist)} m ≤ ${Math.round(radius)} m).`,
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
            title: `${labelPrefix('Batería baja')} — ${device.name}`,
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
            title: `${labelPrefix('Encendido conectado')} — ${device.name}`,
            message: `La moto ha encendido el contacto/ignición.`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'ignition_off') {
        if (prevIgnition && !ignition) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'ignition_off',
            severity: 'info',
            title: `${labelPrefix('Ignición apagada')} — ${device.name}`,
            message: `La moto ha apagado el contacto/ignición.`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'movement_start') {
        const threshold = rule.threshold_value ?? 5;
        if ((prevSpeedKmh ?? 0) < threshold && speedKmh >= threshold) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'movement_start',
            severity: 'info',
            title: `${labelPrefix('Comienzo de movimiento')} — ${device.name}`,
            message: `La moto comenzó a desplazarse (${speedKmh} km/h).`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }

      if (rule.type === 'idle_time') {
        if (ignition && speedKmh === 0 && (prevSpeedKmh ?? 0) === 0) {
          const notif = await this.createNotification({
            userId: device.owner_id,
            deviceId: device.id,
            type: 'idle_time',
            severity: 'warning',
            title: `${labelPrefix('Vehículo en ralentí')} — ${device.name}`,
            message: `El vehículo permanece encendido y detenido (0 km/h).`,
            lat,
            lng,
          });
          if (notif) createdNotifications.push(notif);
        }
      }
    }

    if (this.onMovementCallback && (speedKmh > 5 || (ignition && !prevIgnition))) {
      void this.onMovementCallback({ device, speedKmh, ignition }).catch(() => {});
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
      geofence_enter: {
        severity: 'info',
        title: `Entrada a geocerca — ${device.name}`,
        message: 'La moto ingresó a la zona segura configurada.',
      },
      low_battery: {
        severity: 'warning',
        title: `Batería baja — ${device.name}`,
        message: 'El GPS reporta batería interna por debajo del nivel seguro.',
      },
      ignition_on: {
        severity: 'info',
        title: `Encendido conectado — ${device.name}`,
        message: 'La moto encendió el motor.',
      },
      ignition_off: {
        severity: 'info',
        title: `Ignición apagada — ${device.name}`,
        message: 'La moto apagó el motor/contacto.',
      },
      movement_start: {
        severity: 'info',
        title: `Comienzo de movimiento — ${device.name}`,
        message: 'El vehículo inició desplazamiento.',
      },
      idle_time: {
        severity: 'warning',
        title: `Vehículo en ralentí — ${device.name}`,
        message: 'El vehículo permanece encendido y detenido.',
      },
      offline: {
        severity: 'warning',
        title: `Equipo fuera de línea — ${device.name}`,
        message: 'El rastreador GPS dejó de reportar temporalmente.',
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
