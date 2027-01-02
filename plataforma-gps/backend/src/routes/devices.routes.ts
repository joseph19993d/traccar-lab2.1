import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAuth, requireDeviceAccess } from '../middleware/auth';
import { AlarmEngine } from '../services/alarmEngine';
import { GeocoderService } from '../services/geocoderService';
import {
  calculateRouteSummary,
  exportRouteToCsv,
  exportRouteToGeoJson,
  exportRouteToGpx,
  exportRouteToKml,
} from '../services/routeExporter';
import { TraccarClient } from '../services/traccarClient';
import { WebhookDispatcher } from '../services/webhookDispatcher';
import { WsHub } from '../services/wsHub';
import { isDeviceBillingRestricted } from './billing.routes';
import {
  AlarmRuleRow,
  CommandLogRow,
  CompanyRow,
  DeviceRow,
  LockScheduleRow,
  PositionRow,
  User,
  VEHICLE_ICON_KEYS,
  toAlarmRuleDTO,
  toCommandLogDTO,
  toDeviceDTO,
  toLockScheduleDTO,
  toPositionDTO,
} from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';
import { isValidImageDataUrl, logAudit } from '../utils/audit';

const imageDataSchema = z
  .string()
  .max(140000)
  .refine(isValidImageDataUrl, 'Formato de imagen inválido (usa WebP, JPEG o PNG)');

const createDeviceSchema = z.object({
  ownerId: z.number().int().positive().optional(),
  companyId: z.number().int().positive().nullable().optional(),
  traccarDeviceId: z.number().int().positive().nullable().optional(),
  uniqueId: z.string().min(4).max(64),
  name: z.string().min(2).max(100),
  plate: z.string().max(24).nullable().optional(),
  brand: z.string().max(50).nullable().optional(),
  model: z.string().max(60).nullable().optional(),
  vehicleType: z.enum(['moto', 'car', 'truck']).optional(),
  iconKey: z.enum(VEHICLE_ICON_KEYS).optional(),
  iconColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal inválido (#RRGGBB)')
    .nullable()
    .optional(),
  photoData: imageDataSchema.nullable().optional(),
  planName: z.string().max(60).nullable().optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  speedLimitKmh: z.number().min(10).max(250).optional(),
  geofence: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radiusMeters: z.number().min(50).max(100000),
    })
    .nullable()
    .optional(),
  initialLat: z.number().min(-90).max(90).optional(),
  initialLng: z.number().min(-180).max(180).optional(),
});

const updateDeviceSchema = z.object({
  uniqueId: z.string().min(4).max(64).optional(),
  name: z.string().min(2).max(100).optional(),
  plate: z.string().max(24).nullable().optional(),
  brand: z.string().max(50).nullable().optional(),
  model: z.string().max(60).nullable().optional(),
  vehicleType: z.enum(['moto', 'car', 'truck']).optional(),
  iconKey: z.enum(VEHICLE_ICON_KEYS).optional(),
  iconColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal inválido (#RRGGBB)')
    .nullable()
    .optional(),
  photoData: imageDataSchema.nullable().optional(),
  planName: z.string().max(60).nullable().optional(),
  expiresAt: z.string().max(40).nullable().optional(),
  traccarDeviceId: z.number().int().positive().nullable().optional(),
  speedLimitKmh: z.number().min(10).max(250).optional(),
  geofence: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      radiusMeters: z.number().min(50).max(100000),
    })
    .nullable()
    .optional(),
});

const lockScheduleSchema = z.object({
  name: z.string().min(2).max(100),
  lockTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm (ej. 23:00)'),
  unlockTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:mm (ej. 05:30)')
    .nullable()
    .optional(),
  daysOfWeek: z
    .array(z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']))
    .min(1, 'Elige al menos un día'),
  timezone: z.string().max(64).optional(),
  safeMaxSpeedKmh: z.number().min(0).max(60).optional(),
  enabled: z.boolean().optional(),
});

const alarmRuleSchema = z.object({
  name: z.string().max(100).nullable().optional(),
  type: z.enum([
    'overspeed',
    'geofence_exit',
    'geofence_enter',
    'unauthorized_movement',
    'low_battery',
    'power_cut',
    'sos',
    'ignition_on',
    'ignition_off',
    'movement_start',
    'idle_time',
    'offline',
  ]),
  enabled: z.boolean().optional(),
  thresholdValue: z.number().nullable().optional(),
  notifyWeb: z.boolean().optional(),
  notifyPush: z.boolean().optional(),
});

export function createDevicesRouter(
  db: AppDatabase,
  traccarClient: TraccarClient,
  geocoder: GeocoderService,
  alarmEngine: AlarmEngine,
  wsHub: WsHub,
  webhookDispatcher?: WebhookDispatcher
): Router {
  const router = Router();
  const auth = requireAuth(db);
  const access = requireDeviceAccess(db, 'id');

  // Helper para leer un dispositivo actualizado con datos de su dueño y empresa
  const getDeviceJoined = (id: number) =>
    db.get<DeviceRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
       FROM devices d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN companies c ON c.id = d.company_id
       WHERE d.id = ?`,
      [id]
    );

  // Listar dispositivos (Admin: todos o filtrado por ?companyId= | Cliente: solo los suyos)
  router.get(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const companyFilter = req.query.companyId ? Number(req.query.companyId) : null;
      let rows: DeviceRow[];

      if (req.user!.role === 'admin') {
        if (companyFilter && Number.isInteger(companyFilter) && companyFilter > 0) {
          rows = await db.all<DeviceRow>(
            `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
             FROM devices d
             JOIN users u ON u.id = d.owner_id
             LEFT JOIN companies c ON c.id = d.company_id
             WHERE d.company_id = ?
             ORDER BY d.id ASC`,
            [companyFilter]
          );
        } else {
          rows = await db.all<DeviceRow>(
            `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
             FROM devices d
             JOIN users u ON u.id = d.owner_id
             LEFT JOIN companies c ON c.id = d.company_id
             ORDER BY d.id ASC`
          );
        }
      } else {
        rows = await db.all<DeviceRow>(
          `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
           FROM devices d
           JOIN users u ON u.id = d.owner_id
           LEFT JOIN companies c ON c.id = d.company_id
           WHERE d.owner_id = ?
           ORDER BY d.id ASC`,
          [req.user!.id]
        );
      }

      res.json(
        rows.map((row) => {
          const dto = toDeviceDTO(row);
          if (isDeviceBillingRestricted(row, req.user!.role)) {
            return {
              ...dto,
              lastPosition: null,
              geofence: null,
              accessRestricted: true,
            };
          }
          return dto;
        })
      );
    })
  );

  // Crear dispositivo (valida cupo max_vehicles de la empresa)
  router.post(
    '/',
    auth,
    asyncHandler(async (req, res) => {
      const parsed = createDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const dup = await db.get<{ id: number }>('SELECT id FROM devices WHERE unique_id = ?', [
        parsed.data.uniqueId.trim(),
      ]);
      if (dup) {
        res.status(409).json({ error: 'Ya existe un dispositivo con ese IMEI / uniqueId.' });
        return;
      }

      // Solo el admin puede asignar un dispositivo a otro usuario/empresa al crearlo
      const ownerId =
        req.user!.role === 'admin' && parsed.data.ownerId ? parsed.data.ownerId : req.user!.id;

      const owner = await db.get<User>('SELECT * FROM users WHERE id = ?', [ownerId]);
      if (!owner) {
        res.status(404).json({ error: 'El usuario dueño (ownerId) no existe.' });
        return;
      }

      const companyId =
        req.user!.role === 'admin' && parsed.data.companyId !== undefined
          ? parsed.data.companyId
          : owner.company_id ?? null;

      if (companyId) {
        const comp = await db.get<CompanyRow>('SELECT * FROM companies WHERE id = ?', [companyId]);
        if (!comp) {
          res.status(404).json({ error: 'La empresa indicada no existe.' });
          return;
        }
        const currentCount =
          (
            await db.get<{ c: number }>('SELECT COUNT(*) AS c FROM devices WHERE company_id = ?', [
              companyId,
            ])
          )?.c || 0;
        if (currentCount >= comp.max_vehicles) {
          res.status(409).json({
            error: `La empresa "${comp.name}" alcanzó su cupo máximo de ${comp.max_vehicles} vehículos.`,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      const hasCoords = parsed.data.initialLat !== undefined && parsed.data.initialLng !== undefined;
      const vType = parsed.data.vehicleType || 'moto';
      const defaultIcon = vType === 'car' ? 'car_sedan' : vType === 'truck' ? 'truck' : 'moto_urban';
      const iconKey = parsed.data.iconKey || defaultIcon;
      const isAdmin = req.user!.role === 'admin';
      const inserted = await db.run(
        `INSERT INTO devices (
          owner_id, company_id, traccar_device_id, unique_id, name, plate, brand, model, vehicle_type,
          icon_key, icon_color, photo_data, plan_name, expires_at,
          status, engine_locked, pending_lock, speed_limit_kmh,
          geofence_lat, geofence_lng, geofence_radius_m,
          last_lat, last_lng, last_speed_kmh, last_course, last_battery, last_ignition,
          last_address, last_update, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, 0, 0, 100, 0, NULL, ?, ?)`,
        [
          ownerId,
          companyId,
          parsed.data.traccarDeviceId ?? null,
          parsed.data.uniqueId.trim(),
          parsed.data.name.trim(),
          parsed.data.plate ?? null,
          parsed.data.brand ?? null,
          parsed.data.model ?? null,
          vType,
          iconKey,
          parsed.data.iconColor ?? null,
          parsed.data.photoData ?? null,
          isAdmin ? (parsed.data.planName ?? null) : null,
          isAdmin ? (parsed.data.expiresAt ?? null) : null,
          hasCoords ? 'online' : 'offline',
          parsed.data.speedLimitKmh ?? 80,
          parsed.data.geofence?.lat ?? null,
          parsed.data.geofence?.lng ?? null,
          parsed.data.geofence?.radiusMeters ?? null,
          hasCoords ? parsed.data.initialLat! : null,
          hasCoords ? parsed.data.initialLng! : null,
          hasCoords ? now : null,
          now,
        ]
      );

      if (hasCoords) {
        await db.run(
          `INSERT INTO positions (device_id, lat, lng, altitude, speed_kmh, course, battery, ignition, address, recorded_at)
           VALUES (?, ?, ?, 0, 0, 0, 100, 0, NULL, ?)`,
          [inserted.lastInsertId, parsed.data.initialLat!, parsed.data.initialLng!, now]
        );
      }

      // Alarmas básicas activadas por defecto
      for (const [type, threshold] of [
        ['overspeed', parsed.data.speedLimitKmh ?? 80],
        ['unauthorized_movement', null],
        ['low_battery', 20],
        ['sos', null],
      ] as Array<[string, number | null]>) {
        await db.run(
          `INSERT INTO alarm_rules (device_id, type, enabled, threshold_value, notify_web, notify_push, created_at)
           VALUES (?, ?, 1, ?, 1, 1, ?)`,
          [inserted.lastInsertId, type, threshold, now]
        );
      }

      const dto = toDeviceDTO((await getDeviceJoined(inserted.lastInsertId))!);
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'device_create',
        targetType: 'device',
        targetId: dto.id,
        detail: `Vehículo creado: ${dto.name} (${dto.uniqueId})`,
        ipAddress: req.ip,
      });
      wsHub.broadcastToDeviceSubscribers(ownerId, 'device_update', dto);
      res.status(201).json(dto);
    })
  );

  // Obtener detalle
  router.get('/:id', auth, access, (req, res) => {
    res.json(toDeviceDTO(req.deviceRow!));
  });

  // Editar nombre, placa, marca, modelo, límite velocidad, geocerca
  router.put(
    '/:id',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const parsed = updateDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const d = req.deviceRow!;
      const geo =
        parsed.data.geofence === undefined
          ? { lat: d.geofence_lat, lng: d.geofence_lng, radius: d.geofence_radius_m }
          : parsed.data.geofence === null
          ? { lat: null, lng: null, radius: null }
          : {
              lat: parsed.data.geofence.lat,
              lng: parsed.data.geofence.lng,
              radius: parsed.data.geofence.radiusMeters,
            };

      const isAdmin = req.user!.role === 'admin';
      const nextUniqueId =
        isAdmin && parsed.data.uniqueId ? parsed.data.uniqueId.trim() : d.unique_id;
      if (nextUniqueId !== d.unique_id) {
        const dup = await db.get<{ id: number }>(
          'SELECT id FROM devices WHERE unique_id = ? AND id != ?',
          [nextUniqueId, d.id]
        );
        if (dup) {
          res.status(409).json({ error: 'Ya existe otro dispositivo con ese IMEI / uniqueId.' });
          return;
        }
      }
      await db.run(
        `UPDATE devices SET
           unique_id = ?, name = ?, plate = ?, brand = ?, model = ?, vehicle_type = ?,
           icon_key = ?, icon_color = ?, photo_data = ?, plan_name = ?, expires_at = ?,
           traccar_device_id = ?, speed_limit_kmh = ?,
           geofence_lat = ?, geofence_lng = ?, geofence_radius_m = ?
         WHERE id = ?`,
        [
          nextUniqueId,
          parsed.data.name?.trim() ?? d.name,
          parsed.data.plate !== undefined ? parsed.data.plate : d.plate,
          parsed.data.brand !== undefined ? parsed.data.brand : d.brand,
          parsed.data.model !== undefined ? parsed.data.model : d.model,
          parsed.data.vehicleType ?? d.vehicle_type,
          parsed.data.iconKey ?? d.icon_key ?? 'moto_urban',
          parsed.data.iconColor !== undefined ? parsed.data.iconColor : (d.icon_color ?? null),
          parsed.data.photoData !== undefined ? parsed.data.photoData : (d.photo_data ?? null),
          isAdmin && parsed.data.planName !== undefined ? parsed.data.planName : (d.plan_name ?? null),
          isAdmin && parsed.data.expiresAt !== undefined ? parsed.data.expiresAt : (d.expires_at ?? null),
          parsed.data.traccarDeviceId !== undefined ? parsed.data.traccarDeviceId : d.traccar_device_id,
          parsed.data.speedLimitKmh ?? d.speed_limit_kmh,
          geo.lat,
          geo.lng,
          geo.radius,
          d.id,
        ]
      );

      const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
      wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
      res.json(updated);
    })
  );

  // Eliminar dispositivo
  router.delete(
    '/:id',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      await db.run('DELETE FROM devices WHERE id = ?', [d.id]);
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'device_delete',
        targetType: 'device',
        targetId: d.id,
        detail: `Vehículo eliminado: ${d.name} (${d.unique_id})`,
        ipAddress: req.ip,
      });
      res.status(204).send();
    })
  );

  // Helper de control de vencimiento de suscripción para comandos y seguimiento
  const isSubscriptionExpired = (d: DeviceRow, role: string): boolean => {
    if (role === 'admin' || !d.expires_at) return false;
    const ms = Date.parse(d.expires_at);
    return Number.isFinite(ms) && ms < Date.now();
  };

  const respondPaymentRequired = (res: import('express').Response, d: DeviceRow) => {
    res.status(402).json({
      error: 'Servicio suspendido por falta de pago. Consulta los medios de pago para reactivar.',
      code: 'PAYMENT_REQUIRED',
      billingStatus: d.billing_status || 'overdue',
      billingAction: d.billing_action || 'hide_tracking',
      monthlyFee: Number(d.monthly_fee ?? 0),
      billingNote: d.billing_note ?? null,
      expiredAt: d.expires_at,
    });
  };

  // Ubicación actual + dirección inversa (Nominatim OSM libre)
  router.get(
    '/:id/location',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      if (isDeviceBillingRestricted(d, req.user!.role)) {
        respondPaymentRequired(res, d);
        return;
      }
      if (d.last_lat === null || d.last_lng === null) {
        res.status(404).json({ error: 'Este dispositivo aún no ha reportado ninguna ubicación.' });
        return;
      }

      let address = d.last_address;
      if (!address) {
        address = await geocoder.reverseGeocode(d.last_lat, d.last_lng);
        await db.run('UPDATE devices SET last_address = ? WHERE id = ?', [address, d.id]);
      }

      res.json({
        deviceId: d.id,
        name: d.name,
        plate: d.plate,
        lat: d.last_lat,
        lng: d.last_lng,
        speedKmh: d.last_speed_kmh,
        course: d.last_course,
        battery: d.last_battery,
        ignition: d.last_ignition === 1,
        engineLocked: d.engine_locked === 1,
        pendingLock: d.pending_lock === 1,
        address,
        recordedAt: d.last_update,
      });
    })
  );

  // Bloquear motor (engineStop)
  router.post(
    '/:id/lock',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      if (isDeviceBillingRestricted(d, req.user!.role)) {
        respondPaymentRequired(res, d);
        return;
      }
      if (isSubscriptionExpired(d, req.user!.role)) {
        res.status(402).json({
          error: 'La suscripción de este vehículo venció. Contacta al administrador para renovar.',
          expiredAt: d.expires_at,
        });
        return;
      }
      const forceImmediate = Boolean(req.body?.forceImmediate);
      const now = new Date().toISOString();

      if (!forceImmediate && d.last_speed_kmh > 20) {
        await db.run('UPDATE devices SET pending_lock = 1 WHERE id = ?', [d.id]);
        const detail = `Bloqueo manual puesto en espera de seguridad (velocidad actual ${d.last_speed_kmh} km/h > 20 km/h). Envía forceImmediate:true para forzarlo.`;
        await db.run(
          `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
           VALUES (?, ?, 'engineStop', 'manual', 'pending_stop', ?, ?)`,
          [d.id, req.user!.id, detail, now]
        );
        await alarmEngine.createNotification({
          userId: d.owner_id,
          deviceId: d.id,
          type: 'lock_pending',
          severity: 'warning',
          title: `Bloqueo en espera — ${d.name}`,
          message: detail,
          lat: d.last_lat,
          lng: d.last_lng,
        });
        const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
        wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
        res.status(202).json({ status: 'pending_stop', detail, device: updated });
        return;
      }

      const dispatch = await traccarClient.sendEngineCommand(d.traccar_device_id, 'engineStop', undefined, d.id);
      await db.run('UPDATE devices SET engine_locked = 1, pending_lock = 0, last_ignition = 0 WHERE id = ?', [
        d.id,
      ]);
      await db.run(
        `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
         VALUES (?, ?, 'engineStop', 'manual', ?, ?, ?)`,
        [d.id, req.user!.id, dispatch.status, dispatch.detail, now]
      );
      await alarmEngine.createNotification({
        userId: d.owner_id,
        deviceId: d.id,
        type: 'engine_locked',
        severity: 'warning',
        title: `Motor bloqueado — ${d.name}`,
        message: `Se envió orden de corte de motor desde la cuenta ${req.user!.name}.`,
        lat: d.last_lat,
        lng: d.last_lng,
      });

      const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'engine_lock',
        targetType: 'device',
        targetId: d.id,
        detail: `Motor bloqueado: ${d.name}${forceImmediate ? ' (forzado)' : ''}`,
        ipAddress: req.ip,
      });
      wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
      void webhookDispatcher?.emit('device.locked', {
        deviceId: d.id,
        deviceName: d.name,
        plate: d.plate,
        uniqueId: d.unique_id,
        actor: req.user!.name,
        forceImmediate,
      });
      res.json({ status: dispatch.status, mode: dispatch.mode, detail: dispatch.detail, device: updated });
    })
  );

  // Encender o apagar moto remotamente (ignition: 'start' | 'stop')
  router.post(
    '/:id/ignition',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      if (isDeviceBillingRestricted(d, req.user!.role)) {
        respondPaymentRequired(res, d);
        return;
      }
      if (isSubscriptionExpired(d, req.user!.role)) {
        res.status(402).json({
          error: 'La suscripción de este vehículo venció. Contacta al administrador para renovar.',
          expiredAt: d.expires_at,
        });
        return;
      }
      const action = req.body?.action as 'start' | 'stop' | undefined;
      const forceImmediate = Boolean(req.body?.forceImmediate);
      const now = new Date().toISOString();

      if (action !== 'start' && action !== 'stop') {
        res.status(400).json({ error: 'Acción inválida. Usa { action: "start" | "stop" }.' });
        return;
      }

      if (action === 'stop' && !forceImmediate && d.last_speed_kmh > 20) {
        await db.run('UPDATE devices SET pending_lock = 1 WHERE id = ?', [d.id]);
        const detail = `Apagado puesto en espera de seguridad (velocidad actual ${d.last_speed_kmh} km/h > 20 km/h).`;
        await db.run(
          `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
           VALUES (?, ?, 'engineStop', 'manual', 'pending_stop', ?, ?)`,
          [d.id, req.user!.id, detail, now]
        );
        await alarmEngine.createNotification({
          userId: d.owner_id,
          deviceId: d.id,
          type: 'lock_pending',
          severity: 'warning',
          title: `Apagado seguro en espera — ${d.name}`,
          message: detail,
          lat: d.last_lat,
          lng: d.last_lng,
        });
        const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
        wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
        res.status(202).json({ status: 'pending_stop', action, detail, device: updated });
        return;
      }

      const commandType = action === 'start' ? 'engineStart' : 'engineStop';
      const dispatch = await traccarClient.sendEngineCommand(d.traccar_device_id, commandType, undefined, d.id);

      if (action === 'start') {
        await db.run('UPDATE devices SET engine_locked = 0, pending_lock = 0, last_ignition = 1 WHERE id = ?', [
          d.id,
        ]);
      } else {
        await db.run('UPDATE devices SET engine_locked = 1, pending_lock = 0, last_ignition = 0 WHERE id = ?', [
          d.id,
        ]);
      }

      await db.run(
        `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
         VALUES (?, ?, ?, 'manual', ?, ?, ?)`,
        [d.id, req.user!.id, commandType, dispatch.status, dispatch.detail, now]
      );
      await alarmEngine.createNotification({
        userId: d.owner_id,
        deviceId: d.id,
        type: action === 'start' ? 'engine_started' : 'engine_stopped',
        severity: action === 'start' ? 'info' : 'warning',
        title: action === 'start' ? `Moto encendida — ${d.name}` : `Moto apagada y bloqueada — ${d.name}`,
        message:
          action === 'start'
            ? `${req.user!.name} envió señal de encendido y habilitación de motor.`
            : `${req.user!.name} envió señal de apagado y bloqueo de motor.`,
        lat: d.last_lat,
        lng: d.last_lng,
      });

      const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'engine_ignition',
        targetType: 'device',
        targetId: d.id,
        detail: `Ignición (${action}): ${d.name}${forceImmediate ? ' (forzado)' : ''}`,
        ipAddress: req.ip,
      });
      wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
      res.json({ status: dispatch.status, action, mode: dispatch.mode, detail: dispatch.detail, device: updated });
    })
  );

  // Desbloquear motor (engineResume)
  router.post(
    '/:id/unlock',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      if (isDeviceBillingRestricted(d, req.user!.role)) {
        respondPaymentRequired(res, d);
        return;
      }
      if (isSubscriptionExpired(d, req.user!.role)) {
        res.status(402).json({
          error: 'La suscripción de este vehículo venció. Contacta al administrador para renovar.',
          expiredAt: d.expires_at,
        });
        return;
      }
      const now = new Date().toISOString();
      const dispatch = await traccarClient.sendEngineCommand(d.traccar_device_id, 'engineResume', undefined, d.id);

      await db.run('UPDATE devices SET engine_locked = 0, pending_lock = 0 WHERE id = ?', [d.id]);
      await db.run(
        `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
         VALUES (?, ?, 'engineResume', 'manual', ?, ?, ?)`,
        [d.id, req.user!.id, dispatch.status, dispatch.detail, now]
      );
      await alarmEngine.createNotification({
        userId: d.owner_id,
        deviceId: d.id,
        type: 'engine_unlocked',
        severity: 'info',
        title: `Motor desbloqueado — ${d.name}`,
        message: `La moto fue habilitada nuevamente por ${req.user!.name}.`,
        lat: d.last_lat,
        lng: d.last_lng,
      });

      const updated = toDeviceDTO((await getDeviceJoined(d.id))!);
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'engine_unlock',
        targetType: 'device',
        targetId: d.id,
        detail: `Motor desbloqueado: ${d.name}`,
        ipAddress: req.ip,
      });
      wsHub.broadcastToDeviceSubscribers(d.owner_id, 'device_update', updated);
      void webhookDispatcher?.emit('device.unlocked', {
        deviceId: d.id,
        deviceName: d.name,
        plate: d.plate,
        uniqueId: d.unique_id,
        actor: req.user!.name,
      });
      res.json({ status: dispatch.status, mode: dispatch.mode, detail: dispatch.detail, device: updated });
    })
  );

  // Enviar comando personalizado e historial de comandos
  router.post(
    '/:id/commands',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const d = req.deviceRow!;
      if (isDeviceBillingRestricted(d, req.user!.role)) {
        respondPaymentRequired(res, d);
        return;
      }
      if (isSubscriptionExpired(d, req.user!.role)) {
        res.status(402).json({
          error: 'La suscripción de este vehículo venció. Contacta al administrador para renovar.',
          expiredAt: d.expires_at,
        });
        return;
      }
      const commandType = (req.body?.type || 'custom') as
        | 'engineStop'
        | 'engineResume'
        | 'engineStart'
        | 'custom';
      const customData = typeof req.body?.data === 'string' ? req.body.data : undefined;
      if (!['engineStop', 'engineResume', 'engineStart', 'custom'].includes(commandType)) {
        res.status(400).json({ error: 'Tipo de comando inválido.' });
        return;
      }

      const dispatch = await traccarClient.sendEngineCommand(d.traccar_device_id, commandType, customData, d.id);
      const now = new Date().toISOString();
      const logRes = await db.run(
        `INSERT INTO command_logs (device_id, user_id, command_type, source, status, detail, created_at)
         VALUES (?, ?, ?, 'manual', ?, ?, ?)`,
        [d.id, req.user!.id, commandType, dispatch.status, dispatch.detail, now]
      );
      const row = (await db.get<CommandLogRow>('SELECT * FROM command_logs WHERE id = ?', [
        logRes.lastInsertId,
      ]))!;
      await logAudit(db, {
        userId: req.user!.id,
        userName: req.user!.name,
        action: 'command_custom',
        targetType: 'device',
        targetId: d.id,
        detail: `Comando ${commandType}${customData ? ` (${customData})` : ''} en ${d.name}`,
        ipAddress: req.ip,
      });
      res.status(201).json(toCommandLogDTO(row));
    })
  );

  router.get(
    '/:id/commands',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const rows = await db.all<CommandLogRow>(
        `SELECT * FROM command_logs WHERE device_id = ? ORDER BY created_at DESC LIMIT 100`,
        [req.deviceRow!.id]
      );
      res.json(rows.map(toCommandLogDTO));
    })
  );

  // Consultar historial de ruta + resumen estadístico
  const loadPositions = async (deviceId: number, from?: string, to?: string) => {
    const conditions: string[] = ['device_id = ?'];
    const params: (string | number)[] = [deviceId];
    if (from) {
      conditions.push('recorded_at >= ?');
      params.push(from);
    }
    if (to) {
      conditions.push('recorded_at <= ?');
      params.push(to);
    }
    const rows = await db.all<PositionRow>(
      `SELECT * FROM positions WHERE ${conditions.join(' AND ')} ORDER BY recorded_at ASC`,
      params
    );
    return rows.map(toPositionDTO);
  };

  router.get(
    '/:id/route',
    auth,
    access,
    asyncHandler(async (req, res) => {
      if (isDeviceBillingRestricted(req.deviceRow!, req.user!.role)) {
        respondPaymentRequired(res, req.deviceRow!);
        return;
      }
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
      const positions = await loadPositions(req.deviceRow!.id, from, to);
      const summary = calculateRouteSummary(positions);
      res.json({
        device: toDeviceDTO(req.deviceRow!),
        summary,
        positions,
      });
    })
  );

  // Exportar ruta descargable en GPX, KML, CSV o GeoJSON
  router.get(
    '/:id/route/export',
    auth,
    access,
    asyncHandler(async (req, res) => {
      if (isDeviceBillingRestricted(req.deviceRow!, req.user!.role)) {
        respondPaymentRequired(res, req.deviceRow!);
        return;
      }
      const format = String(req.query.format || 'gpx').toLowerCase();
      const from = typeof req.query.from === 'string' && req.query.from ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' && req.query.to ? req.query.to : undefined;
      const deviceDTO = toDeviceDTO(req.deviceRow!);
      const positions = await loadPositions(deviceDTO.id, from, to);
      const safeSlug = (deviceDTO.plate || deviceDTO.name).replace(/[^a-zA-Z0-9_-]/g, '_');

      switch (format) {
        case 'gpx':
          res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="ruta-${safeSlug}.gpx"`);
          res.send(exportRouteToGpx(deviceDTO, positions));
          break;
        case 'kml':
          res.setHeader('Content-Type', 'application/vnd.google-earth.kml+xml; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="ruta-${safeSlug}.kml"`);
          res.send(exportRouteToKml(deviceDTO, positions));
          break;
        case 'csv':
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="ruta-${safeSlug}.csv"`);
          res.send(exportRouteToCsv(deviceDTO, positions));
          break;
        case 'geojson':
          res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
          res.setHeader('Content-Disposition', `attachment; filename="ruta-${safeSlug}.geojson"`);
          res.json(exportRouteToGeoJson(deviceDTO, positions));
          break;
        default:
          res.status(400).json({ error: 'Formato no soportado. Usa: gpx, kml, csv o geojson.' });
      }
    })
  );

  // =========================================================================
  // HORARIOS DE BLOQUEO Y DESBLOQUEO PROGRAMADO
  // =========================================================================
  router.get(
    '/:id/lock-schedules',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const rows = await db.all<LockScheduleRow>(
        `SELECT * FROM lock_schedules WHERE device_id = ? ORDER BY id DESC`,
        [req.deviceRow!.id]
      );
      res.json(rows.map(toLockScheduleDTO));
    })
  );

  router.post(
    '/:id/lock-schedules',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const parsed = lockScheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const now = new Date().toISOString();
      const resInsert = await db.run(
        `INSERT INTO lock_schedules (
          device_id, name, lock_time, unlock_time, days_of_week, timezone, safe_max_speed_kmh, enabled, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.deviceRow!.id,
          parsed.data.name.trim(),
          parsed.data.lockTime,
          parsed.data.unlockTime ?? null,
          JSON.stringify(parsed.data.daysOfWeek),
          parsed.data.timezone || 'America/Bogota',
          parsed.data.safeMaxSpeedKmh ?? 10,
          parsed.data.enabled === false ? 0 : 1,
          now,
        ]
      );

      const row = (await db.get<LockScheduleRow>('SELECT * FROM lock_schedules WHERE id = ?', [
        resInsert.lastInsertId,
      ]))!;
      res.status(201).json(toLockScheduleDTO(row));
    })
  );

  router.put(
    '/:id/lock-schedules/:scheduleId',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const scheduleId = Number(req.params.scheduleId);
      const existing = await db.get<LockScheduleRow>(
        'SELECT * FROM lock_schedules WHERE id = ? AND device_id = ?',
        [scheduleId, req.deviceRow!.id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Horario de bloqueo no encontrado.' });
        return;
      }

      const parsed = lockScheduleSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      await db.run(
        `UPDATE lock_schedules SET
           name = ?, lock_time = ?, unlock_time = ?, days_of_week = ?,
           timezone = ?, safe_max_speed_kmh = ?, enabled = ?
         WHERE id = ?`,
        [
          parsed.data.name?.trim() ?? existing.name,
          parsed.data.lockTime ?? existing.lock_time,
          parsed.data.unlockTime !== undefined ? parsed.data.unlockTime : existing.unlock_time,
          parsed.data.daysOfWeek ? JSON.stringify(parsed.data.daysOfWeek) : existing.days_of_week,
          parsed.data.timezone ?? existing.timezone,
          parsed.data.safeMaxSpeedKmh ?? existing.safe_max_speed_kmh,
          parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
          scheduleId,
        ]
      );

      const updated = (await db.get<LockScheduleRow>('SELECT * FROM lock_schedules WHERE id = ?', [
        scheduleId,
      ]))!;
      res.json(toLockScheduleDTO(updated));
    })
  );

  router.delete(
    '/:id/lock-schedules/:scheduleId',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const scheduleId = Number(req.params.scheduleId);
      const existing = await db.get<LockScheduleRow>(
        'SELECT * FROM lock_schedules WHERE id = ? AND device_id = ?',
        [scheduleId, req.deviceRow!.id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Horario de bloqueo no encontrado.' });
        return;
      }
      await db.run('DELETE FROM lock_schedules WHERE id = ?', [scheduleId]);
      res.status(204).send();
    })
  );

  // =========================================================================
  // REGLAS DE ALARMA POR DISPOSITIVO
  // =========================================================================
  router.get(
    '/:id/alarms',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const rows = await db.all<AlarmRuleRow>(
        `SELECT * FROM alarm_rules WHERE device_id = ? ORDER BY id ASC`,
        [req.deviceRow!.id]
      );
      res.json(rows.map(toAlarmRuleDTO));
    })
  );

  router.post(
    '/:id/alarms',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const parsed = alarmRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      const now = new Date().toISOString();
      const resInsert = await db.run(
        `INSERT INTO alarm_rules (device_id, name, type, enabled, threshold_value, notify_web, notify_push, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.deviceRow!.id,
          parsed.data.name?.trim() || null,
          parsed.data.type,
          parsed.data.enabled === false ? 0 : 1,
          parsed.data.thresholdValue ?? null,
          parsed.data.notifyWeb === false ? 0 : 1,
          parsed.data.notifyPush === false ? 0 : 1,
          now,
        ]
      );

      const row = (await db.get<AlarmRuleRow>('SELECT * FROM alarm_rules WHERE id = ?', [
        resInsert.lastInsertId,
      ]))!;
      res.status(201).json(toAlarmRuleDTO(row));
    })
  );

  router.put(
    '/:id/alarms/:alarmId',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const alarmId = Number(req.params.alarmId);
      const existing = await db.get<AlarmRuleRow>(
        'SELECT * FROM alarm_rules WHERE id = ? AND device_id = ?',
        [alarmId, req.deviceRow!.id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Regla de alarma no encontrada.' });
        return;
      }

      const parsed = alarmRuleSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos inválidos', details: parsed.error.flatten() });
        return;
      }

      await db.run(
        `UPDATE alarm_rules SET name = ?, enabled = ?, threshold_value = ?, notify_web = ?, notify_push = ? WHERE id = ?`,
        [
          parsed.data.name !== undefined ? parsed.data.name?.trim() || null : existing.name,
          parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : existing.enabled,
          parsed.data.thresholdValue !== undefined ? parsed.data.thresholdValue : existing.threshold_value,
          parsed.data.notifyWeb !== undefined ? (parsed.data.notifyWeb ? 1 : 0) : existing.notify_web,
          parsed.data.notifyPush !== undefined ? (parsed.data.notifyPush ? 1 : 0) : existing.notify_push,
          alarmId,
        ]
      );

      const updated = (await db.get<AlarmRuleRow>('SELECT * FROM alarm_rules WHERE id = ?', [alarmId]))!;
      res.json(toAlarmRuleDTO(updated));
    })
  );

  router.delete(
    '/:id/alarms/:alarmId',
    auth,
    access,
    asyncHandler(async (req, res) => {
      const alarmId = Number(req.params.alarmId);
      const existing = await db.get<AlarmRuleRow>(
        'SELECT * FROM alarm_rules WHERE id = ? AND device_id = ?',
        [alarmId, req.deviceRow!.id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Regla de alarma no encontrada.' });
        return;
      }
      await db.run('DELETE FROM alarm_rules WHERE id = ?', [alarmId]);
      res.status(204).send();
    })
  );

  return router;
}
