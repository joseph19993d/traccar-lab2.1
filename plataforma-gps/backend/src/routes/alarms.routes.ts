import { Router } from 'express';
import { z } from 'zod';
import { AppDatabase } from '../db/database';
import { requireAuth } from '../middleware/auth';
import { AlarmRuleRow, DeviceRow, toAlarmRuleDTO } from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';

const ALARM_TYPES = [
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
] as const;

const bulkAlarmSchema = z.object({
  deviceIds: z.array(z.number().int().positive()).min(1, 'Selecciona al menos un dispositivo'),
  name: z.string().min(2, 'Nombre muy corto').max(100),
  type: z.enum(ALARM_TYPES),
  thresholdValue: z.number().nullable().optional(),
  enabled: z.boolean().optional(),
  notifyWeb: z.boolean().optional(),
  notifyPush: z.boolean().optional(),
});

/**
 * Gestión global de Alertas estilo plataforma profesional:
 *  - GET /api/v1/alarms: lista todas las alertas de los dispositivos del usuario (admin: todas).
 *  - POST /api/v1/alarms/bulk: crea una alerta con nombre personalizado sobre múltiples vehículos.
 */
export function createAlarmsRouter(db: AppDatabase): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      let rows: AlarmRuleRow[];
      if (req.user!.role === 'admin') {
        rows = await db.all<AlarmRuleRow>(
          `SELECT a.*, d.name AS device_name, d.plate AS device_plate
           FROM alarm_rules a
           JOIN devices d ON d.id = a.device_id
           ORDER BY a.id DESC`
        );
      } else {
        rows = await db.all<AlarmRuleRow>(
          `SELECT a.*, d.name AS device_name, d.plate AS device_plate
           FROM alarm_rules a
           JOIN devices d ON d.id = a.device_id
           WHERE d.owner_id = ?
           ORDER BY a.id DESC`,
          [req.user!.id]
        );
      }
      res.json(rows.map(toAlarmRuleDTO));
    })
  );

  router.post(
    '/bulk',
    asyncHandler(async (req, res) => {
      const parsed = bulkAlarmSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Datos de alerta inválidos', details: parsed.error.flatten() });
        return;
      }

      const uniqueIds = Array.from(new Set(parsed.data.deviceIds));
      const devicesToApply: DeviceRow[] = [];

      for (const devId of uniqueIds) {
        const dev = await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [devId]);
        if (!dev) {
          res.status(404).json({ error: `Dispositivo ${devId} no encontrado.` });
          return;
        }
        if (req.user!.role !== 'admin' && dev.owner_id !== req.user!.id) {
          res.status(403).json({
            error: `Acceso denegado: el dispositivo ${dev.name} no pertenece a tu cuenta.`,
          });
          return;
        }
        devicesToApply.push(dev);
      }

      const now = new Date().toISOString();
      const created: AlarmRuleRow[] = [];
      for (const dev of devicesToApply) {
        const inserted = await db.run(
          `INSERT INTO alarm_rules (device_id, name, type, enabled, threshold_value, notify_web, notify_push, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            dev.id,
            parsed.data.name.trim(),
            parsed.data.type,
            parsed.data.enabled === false ? 0 : 1,
            parsed.data.thresholdValue ?? null,
            parsed.data.notifyWeb === false ? 0 : 1,
            parsed.data.notifyPush === false ? 0 : 1,
            now,
          ]
        );
        const row = await db.get<AlarmRuleRow>(
          `SELECT a.*, d.name AS device_name, d.plate AS device_plate
           FROM alarm_rules a
           JOIN devices d ON d.id = a.device_id
           WHERE a.id = ?`,
          [inserted.lastInsertId]
        );
        if (row) created.push(row);
      }

      res.status(201).json(created.map(toAlarmRuleDTO));
    })
  );

  return router;
}
