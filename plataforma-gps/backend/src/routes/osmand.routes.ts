import { Router } from 'express';
import { AppDatabase } from '../db/database';
import { AlarmEngine } from '../services/alarmEngine';
import { PositionService } from '../services/gpsSimulator';
import { mapTraccarAlarm } from '../services/traccarSyncService';
import { DeviceRow } from '../types/models';
import { asyncHandler } from '../utils/asyncHandler';

const KNOTS_TO_KMH = 1.852;

function toNum(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function toBool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'true' || s === '1') return true;
    if (s === 'false' || s === '0') return false;
  }
  return undefined;
}

function parseTimestamp(v: unknown): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const num = toNum(v);
  if (num !== undefined) {
    const ms = num < 1e12 ? num * 1000 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof v === 'string') {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return undefined;
}

/**
 * Receptor HTTP nativo del protocolo OsmAnd (Traccar Client Android / iOS).
 * Permite conectar celulares DIRECTAMENTE a trackergpsX sin usar el Traccar antiguo (:8082).
 *
 * Soporta:
 *  - Formato moderno Traccar Client v9+ (POST JSON con device_id + location.coords)
 *  - Formato clásico OsmAnd (GET/POST query string o form-urlencoded: ?id=...&lat=...&lon=...)
 */
export function createOsmAndRouter(
  db: AppDatabase,
  positionService: PositionService,
  alarmEngine: AlarmEngine
): Router {
  const router = Router();

  const handleRequest = asyncHandler(async (req, res) => {
    const isJsonBody =
      req.method === 'POST' &&
      req.body &&
      typeof req.body === 'object' &&
      ('device_id' in req.body || ('location' in req.body && typeof req.body.location === 'object'));

    // =========================================================================
    // 1. Formato moderno Traccar Client v9+ (JSON POST)
    // =========================================================================
    if (isJsonBody) {
      const body = req.body as Record<string, unknown>;
      const rawId = body.device_id ?? body.id ?? body.uniqueId;
      const uniqueId = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';

      if (!uniqueId) {
        res.status(400).json({ error: 'Falta device_id en el payload OsmAnd JSON.' });
        return;
      }

      const device = await db.get<DeviceRow>('SELECT * FROM devices WHERE unique_id = ?', [uniqueId]);
      if (!device) {
        res.status(404).json({ error: `Dispositivo "${uniqueId}" no registrado en trackergpsX.` });
        return;
      }

      const location = (body.location && typeof body.location === 'object'
        ? body.location
        : {}) as Record<string, unknown>;
      const coords = (location.coords && typeof location.coords === 'object'
        ? location.coords
        : {}) as Record<string, unknown>;
      const batteryObj = (location.battery && typeof location.battery === 'object'
        ? location.battery
        : {}) as Record<string, unknown>;
      const extras = (location.extras && typeof location.extras === 'object'
        ? location.extras
        : {}) as Record<string, unknown>;

      const lat = toNum(coords.latitude ?? body.lat);
      const lng = toNum(coords.longitude ?? body.lon);
      const speedMps = toNum(coords.speed);
      const speedKmh = speedMps !== undefined && speedMps >= 0 ? Number((speedMps * 3.6).toFixed(2)) : 0;
      const course = toNum(coords.heading);
      const altitude = toNum(coords.altitude);
      const battLevel = toNum(batteryObj.level);
      const battery =
        battLevel !== undefined
          ? Math.max(0, Math.min(100, Math.round(battLevel <= 1 ? battLevel * 100 : battLevel)))
          : device.last_battery;
      const isMoving = toBool(location.is_moving);
      const ignition = isMoving !== undefined ? isMoving || speedKmh > 1 : speedKmh > 1;
      const recordedAt = parseTimestamp(location.timestamp);

      if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        await positionService.ingest({
          deviceId: device.id,
          lat,
          lng,
          altitude: altitude ?? 0,
          speedKmh,
          course: course !== undefined && course >= 0 ? Math.round(course) % 360 : device.last_course,
          battery,
          ignition,
          recordedAt,
        });
      }

      const rawAlarm = location.alarm ?? extras.alarm ?? body.alarm;
      const mappedAlarm = mapTraccarAlarm(rawAlarm);
      if (mappedAlarm) {
        const refreshed = (await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [device.id])) || device;
        await alarmEngine.triggerManualAlarm(refreshed, mappedAlarm);
      }

      res.status(200).json({ ok: true, deviceId: device.id, uniqueId });
      return;
    }

    // =========================================================================
    // 2. Formato clásico OsmAnd (GET query string / POST form-urlencoded)
    // =========================================================================
    const q: Record<string, unknown> = {
      ...(req.query as Record<string, unknown>),
      ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
    };

    const rawId = q.id ?? q.deviceid ?? q.device_id;
    const uniqueId = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId).trim() : '';
    if (!uniqueId) {
      res.status(400).send('Missing id parameter');
      return;
    }

    const device = await db.get<DeviceRow>('SELECT * FROM devices WHERE unique_id = ?', [uniqueId]);
    if (!device) {
      res.status(400).send('Unknown device');
      return;
    }

    let lat = toNum(q.lat ?? q.latitude);
    let lng = toNum(q.lon ?? q.lng ?? q.longitude);
    if ((lat === undefined || lng === undefined) && typeof q.location === 'string') {
      const parts = q.location.split(',');
      if (parts.length === 2) {
        lat = toNum(parts[0]);
        lng = toNum(parts[1]);
      }
    }

    const speedKnots = toNum(q.speed);
    const speedKmh =
      speedKnots !== undefined && speedKnots >= 0 ? Number((speedKnots * KNOTS_TO_KMH).toFixed(2)) : 0;
    const course = toNum(q.bearing ?? q.heading ?? q.course);
    const altitude = toNum(q.altitude ?? q.alt);
    const rawBatt = toNum(q.batt ?? q.battery);
    const battery =
      rawBatt !== undefined
        ? Math.max(0, Math.min(100, Math.round(rawBatt)))
        : device.last_battery;
    const rawIgn = toBool(q.ignition);
    const ignition = rawIgn !== undefined ? rawIgn : speedKmh > 1;
    const recordedAt = parseTimestamp(q.timestamp);

    if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      await positionService.ingest({
        deviceId: device.id,
        lat,
        lng,
        altitude: altitude ?? 0,
        speedKmh,
        course: course !== undefined && course >= 0 ? Math.round(course) % 360 : device.last_course,
        battery,
        ignition,
        recordedAt,
      });
    } else {
      // Actualiza estado en línea aunque solo venga heartbeat/alarma
      await db.run('UPDATE devices SET status = ? WHERE id = ?', ['online', device.id]);
    }

    const mappedAlarm = mapTraccarAlarm(q.alarm);
    if (mappedAlarm) {
      const refreshed = (await db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [device.id])) || device;
      await alarmEngine.triggerManualAlarm(refreshed, mappedAlarm);
    }

    res.status(200).send('OK');
  });

  router.get('/', handleRequest);
  router.post('/', handleRequest);

  return router;
}
