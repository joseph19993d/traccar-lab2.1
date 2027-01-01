import { env } from '../config/env';
import { AppDatabase } from '../db/database';
import { AlarmType, DeviceRow } from '../types/models';
import { AlarmEngine } from './alarmEngine';
import { PositionService } from './gpsSimulator';
import { TraccarClient } from './traccarClient';

export interface ParsedTraccarPayload {
  uniqueId?: string;
  traccarDeviceId?: number;
  lat?: number;
  lng?: number;
  altitude?: number;
  speedKmh?: number;
  course?: number;
  battery?: number;
  ignition?: boolean;
  address?: string;
  recordedAt?: string;
  alarm?: AlarmType | null;
}

export interface WebhookProcessResult {
  valid: boolean;
  processed: boolean;
  ignored?: boolean;
  reason?: string;
  deviceId?: number;
  autoLinked?: boolean;
  ingested?: boolean;
  alarmTriggered?: boolean;
}

export interface SyncResult {
  skipped: boolean;
  reason?: string;
  traccarDevices: number;
  linked: number;
  positionsIngested: number;
}

const KNOTS_TO_KMH = 1.852;

/**
 * Traduce códigos de alarma nativos de Traccar (VL03, WanWay, GL06 / GT06)
 * a los tipos de alarma soportados por MotoTrack GPS.
 */
export function mapTraccarAlarm(rawAlarm?: unknown): AlarmType | null {
  if (typeof rawAlarm !== 'string' || !rawAlarm.trim()) return null;
  const normalized = rawAlarm.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  switch (normalized) {
    case 'sos':
      return 'sos';
    case 'powercut':
    case 'poweroff':
    case 'removing':
      return 'power_cut';
    case 'lowbattery':
    case 'lowpower':
      return 'low_battery';
    case 'overspeed':
      return 'overspeed';
    case 'geofenceexit':
      return 'geofence_exit';
    case 'geofenceenter':
      return 'geofence_enter';
    case 'ignitionon':
      return 'ignition_on';
    case 'ignitionoff':
      return 'ignition_off';
    case 'devicemoving':
    case 'movementstart':
      return 'movement_start';
    case 'idle':
    case 'idling':
      return 'idle_time';
    case 'deviceoffline':
    case 'offline':
      return 'offline';
    case 'movement':
    case 'unauthorizedmovement':
    case 'vibration':
    case 'tampering':
      return 'unauthorized_movement';
    default:
      return null;
  }
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Acepta payloads en:
 *  1. Formato oficial Traccar forward.json: { position: {...}, device?: {...} }
 *  2. Formato evento Traccar: { event: {...}, position?: {...}, device?: {...} }
 *  3. Formato JSON plano: { uniqueId, traccarDeviceId, lat, lng, speedKmh, battery, ignition, alarm }
 */
export function parseTraccarWebhookPayload(body: unknown): ParsedTraccarPayload | null {
  if (!body || typeof body !== 'object') return null;
  const obj = body as Record<string, unknown>;

  const hasNested =
    (obj.position && typeof obj.position === 'object') ||
    (obj.device && typeof obj.device === 'object') ||
    (obj.event && typeof obj.event === 'object');

  if (hasNested) {
    const pos = (obj.position && typeof obj.position === 'object'
      ? obj.position
      : undefined) as Record<string, unknown> | undefined;
    const dev = (obj.device && typeof obj.device === 'object'
      ? obj.device
      : undefined) as Record<string, unknown> | undefined;
    const evt = (obj.event && typeof obj.event === 'object'
      ? obj.event
      : undefined) as Record<string, unknown> | undefined;

    const posAttrs = (pos?.attributes && typeof pos.attributes === 'object'
      ? pos.attributes
      : {}) as Record<string, unknown>;
    const evtAttrs = (evt?.attributes && typeof evt.attributes === 'object'
      ? evt.attributes
      : {}) as Record<string, unknown>;

    const traccarDeviceIdRaw = dev?.id ?? pos?.deviceId ?? evt?.deviceId;
    const traccarDeviceId = toFiniteNumber(traccarDeviceIdRaw);
    const uniqueId =
      typeof dev?.uniqueId === 'string' && dev.uniqueId.trim()
        ? dev.uniqueId.trim()
        : typeof obj.uniqueId === 'string' && obj.uniqueId.trim()
        ? obj.uniqueId.trim()
        : undefined;

    const lat = toFiniteNumber(pos?.latitude ?? pos?.lat);
    const lng = toFiniteNumber(pos?.longitude ?? pos?.lng);
    const speedKnots = toFiniteNumber(pos?.speed);
    const speedKmh =
      speedKnots !== undefined ? Number((speedKnots * KNOTS_TO_KMH).toFixed(1)) : undefined;

    const batteryLevel = toFiniteNumber(posAttrs.batteryLevel);
    const battery = batteryLevel !== undefined ? Math.max(0, Math.min(100, batteryLevel)) : undefined;
    const ignition =
      typeof posAttrs.ignition === 'boolean' ? posAttrs.ignition : undefined;
    const address = typeof pos?.address === 'string' && pos.address.trim() ? pos.address.trim() : undefined;
    const recordedAt =
      (typeof pos?.fixTime === 'string' && pos.fixTime) ||
      (typeof pos?.deviceTime === 'string' && pos.deviceTime) ||
      (typeof evt?.eventTime === 'string' && evt.eventTime) ||
      undefined;

    const rawAlarm = posAttrs.alarm ?? evtAttrs.alarm ?? evt?.type;
    const alarm = mapTraccarAlarm(rawAlarm);

    if (!uniqueId && !traccarDeviceId) return null;
    if ((lat === undefined || lng === undefined) && !alarm) return null;

    return {
      uniqueId,
      traccarDeviceId: traccarDeviceId !== undefined ? Math.trunc(traccarDeviceId) : undefined,
      lat,
      lng,
      altitude: toFiniteNumber(pos?.altitude),
      speedKmh,
      course: toFiniteNumber(pos?.course),
      battery,
      ignition,
      address,
      recordedAt,
      alarm,
    };
  }

  // Formato JSON plano
  const uniqueId =
    typeof obj.uniqueId === 'string' && obj.uniqueId.trim() ? obj.uniqueId.trim() : undefined;
  const traccarDeviceId = toFiniteNumber(obj.traccarDeviceId);
  const lat = toFiniteNumber(obj.lat ?? obj.latitude);
  const lng = toFiniteNumber(obj.lng ?? obj.longitude);
  const speedKmh = toFiniteNumber(obj.speedKmh);
  const battery = toFiniteNumber(obj.battery);
  const ignition = typeof obj.ignition === 'boolean' ? obj.ignition : undefined;
  const address = typeof obj.address === 'string' && obj.address.trim() ? obj.address.trim() : undefined;
  const recordedAt = typeof obj.recordedAt === 'string' && obj.recordedAt ? obj.recordedAt : undefined;
  const alarm = mapTraccarAlarm(obj.alarm);

  if (!uniqueId && !traccarDeviceId) return null;
  if ((lat === undefined || lng === undefined) && !alarm) return null;

  return {
    uniqueId,
    traccarDeviceId: traccarDeviceId !== undefined ? Math.trunc(traccarDeviceId) : undefined,
    lat,
    lng,
    altitude: toFiniteNumber(obj.altitude),
    speedKmh,
    course: toFiniteNumber(obj.course),
    battery,
    ignition,
    address,
    recordedAt,
    alarm,
  };
}

/**
 * Servicio de integración en tiempo real Traccar <-> MotoTrack GPS.
 * Compatible con equipos físicos Concox VL03, Waygo/WanWay y GL06/Gnxys (protocolo GT06).
 */
export class TraccarSyncService {
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;

  constructor(
    private db: AppDatabase,
    private traccarClient: TraccarClient,
    private positionService: PositionService,
    private alarmEngine: AlarmEngine
  ) {}

  isRunning(): boolean {
    return this.timer !== null;
  }

  start(intervalMs = 15000): void {
    if (this.timer) return;
    // Primera sincronización inmediata sin bloquear arranque
    void this.syncNow().catch((err) => {
      console.warn('[TraccarSync] Error inicial:', (err as Error).message);
    });
    this.timer = setInterval(() => {
      void this.syncNow().catch((err) => {
        console.warn('[TraccarSync] Error en sincronización periódica:', (err as Error).message);
      });
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processWebhook(body: unknown): Promise<WebhookProcessResult> {
    const parsed = parseTraccarWebhookPayload(body);
    if (!parsed) {
      return {
        valid: false,
        processed: false,
        reason: 'Payload inválido: incluye uniqueId/traccarDeviceId y coordenadas o alarma.',
      };
    }

    let device: DeviceRow | undefined;
    if (parsed.traccarDeviceId) {
      device = await this.db.get<DeviceRow>(
        'SELECT * FROM devices WHERE traccar_device_id = ?',
        [parsed.traccarDeviceId]
      );
    }
    if (!device && parsed.uniqueId) {
      device = await this.db.get<DeviceRow>(
        'SELECT * FROM devices WHERE unique_id = ?',
        [parsed.uniqueId]
      );
    }

    if (!device) {
      return {
        valid: true,
        processed: false,
        ignored: true,
        reason: 'Dispositivo no registrado en MotoTrack',
      };
    }

    let autoLinked = false;
    if (parsed.traccarDeviceId && !device.traccar_device_id) {
      await this.db.run('UPDATE devices SET traccar_device_id = ? WHERE id = ?', [
        parsed.traccarDeviceId,
        device.id,
      ]);
      device.traccar_device_id = parsed.traccarDeviceId;
      autoLinked = true;
    }

    let ingested = false;
    if (parsed.lat !== undefined && parsed.lng !== undefined) {
      await this.positionService.ingest({
        deviceId: device.id,
        lat: parsed.lat,
        lng: parsed.lng,
        altitude: parsed.altitude,
        speedKmh: parsed.speedKmh ?? 0,
        course: parsed.course,
        battery: parsed.battery,
        ignition: parsed.ignition,
        address: parsed.address,
        recordedAt: parsed.recordedAt,
      });
      ingested = true;
      const refreshed = await this.db.get<DeviceRow>('SELECT * FROM devices WHERE id = ?', [device.id]);
      if (refreshed) device = refreshed;
    }

    let alarmTriggered = false;
    if (parsed.alarm) {
      await this.alarmEngine.triggerManualAlarm(device, parsed.alarm);
      alarmTriggered = true;
    }

    return {
      valid: true,
      processed: true,
      deviceId: device.id,
      autoLinked,
      ingested,
      alarmTriggered,
    };
  }

  async syncNow(): Promise<SyncResult> {
    if (env.TRACCAR_MODE === 'simulator') {
      return {
        skipped: true,
        reason: 'TRACCAR_MODE=simulator',
        traccarDevices: 0,
        linked: 0,
        positionsIngested: 0,
      };
    }
    if (!this.traccarClient.hasCredentials()) {
      return {
        skipped: true,
        reason: 'Falta TRACCAR_TOKEN o TRACCAR_EMAIL/TRACCAR_PASSWORD',
        traccarDevices: 0,
        linked: 0,
        positionsIngested: 0,
      };
    }
    if (this.syncing) {
      return {
        skipped: true,
        reason: 'Sincronización ya en curso',
        traccarDevices: 0,
        linked: 0,
        positionsIngested: 0,
      };
    }

    this.syncing = true;
    try {
      const [traccarDevices, latestPositions] = await Promise.all([
        this.traccarClient.fetchDevices(),
        this.traccarClient.fetchLatestPositions(),
      ]);

      const posByTraccarId = new Map(latestPositions.map((p) => [p.deviceId, p]));
      const localDevices = await this.db.all<DeviceRow>('SELECT * FROM devices');
      const localByTraccarId = new Map<number, DeviceRow>();
      const localByImei = new Map<string, DeviceRow>();
      for (const d of localDevices) {
        if (d.traccar_device_id) localByTraccarId.set(d.traccar_device_id, d);
        localByImei.set(d.unique_id.trim(), d);
      }

      let linked = 0;
      let positionsIngested = 0;

      for (const td of traccarDevices) {
        let local = localByTraccarId.get(td.id) || localByImei.get(td.uniqueId.trim());
        if (!local) continue;

        if (!local.traccar_device_id) {
          await this.db.run('UPDATE devices SET traccar_device_id = ? WHERE id = ?', [
            td.id,
            local.id,
          ]);
          local.traccar_device_id = td.id;
          linked += 1;
        }

        const pos = posByTraccarId.get(td.id);
        if (!pos) continue;

        const recordedAt = pos.fixTime || pos.deviceTime || new Date().toISOString();
        const remoteMs = Date.parse(recordedAt);
        const localMs = local.last_update ? Date.parse(local.last_update) : 0;

        if (Number.isFinite(remoteMs) && remoteMs <= localMs) {
          continue;
        }

        const attrs = pos.attributes || {};
        const battRaw = toFiniteNumber(attrs.batteryLevel);
        await this.positionService.ingest({
          deviceId: local.id,
          lat: pos.latitude,
          lng: pos.longitude,
          altitude: pos.altitude,
          speedKmh:
            pos.speed !== undefined ? Number((pos.speed * KNOTS_TO_KMH).toFixed(1)) : 0,
          course: pos.course,
          battery: battRaw !== undefined ? Math.max(0, Math.min(100, battRaw)) : undefined,
          ignition: typeof attrs.ignition === 'boolean' ? attrs.ignition : undefined,
          address: pos.address || undefined,
          recordedAt,
        });
        positionsIngested += 1;
      }

      return {
        skipped: false,
        traccarDevices: traccarDevices.length,
        linked,
        positionsIngested,
      };
    } finally {
      this.syncing = false;
    }
  }
}
