import { AppDatabase } from '../db/database';
import { DeviceRow, PositionRow, toDeviceDTO, toPositionDTO } from '../types/models';
import { computeBearingDegrees } from '../utils/geo';
import { AlarmEngine } from './alarmEngine';
import { GeocoderService } from './geocoderService';
import { WsHub } from './wsHub';

export interface IngestPositionInput {
  deviceId: number;
  lat: number;
  lng: number;
  altitude?: number;
  speedKmh: number;
  course?: number;
  battery?: number;
  ignition?: boolean;
  address?: string;
  recordedAt?: string;
}

/**
 * Servicio central de ingesta de posiciones (usado por el simulador,
 * por /api/v1/test/simulate-position y extensible para webhooks de Traccar).
 */
export class PositionService {
  constructor(
    private db: AppDatabase,
    private geocoder: GeocoderService,
    private alarmEngine: AlarmEngine,
    private wsHub: WsHub
  ) {}

  async ingest(input: IngestPositionInput) {
    const device = await this.db.get<DeviceRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
       FROM devices d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN companies c ON c.id = d.company_id
       WHERE d.id = ?`,
      [input.deviceId]
    );
    if (!device) return null;

    const prevIgnition = device.last_ignition === 1;
    const prevLat = device.last_lat;
    const prevLng = device.last_lng;
    const prevSpeedKmh = device.last_speed_kmh;
    const course =
      input.course !== undefined
        ? Math.round(input.course)
        : device.last_lat !== null && device.last_lng !== null
        ? Math.round(computeBearingDegrees(device.last_lat, device.last_lng, input.lat, input.lng))
        : 0;
    const battery = input.battery !== undefined ? input.battery : device.last_battery;
    const ignition = input.ignition !== undefined ? input.ignition : input.speedKmh > 0;
    const recordedAt = input.recordedAt || new Date().toISOString();
    const address = input.address || (await this.geocoder.reverseGeocode(input.lat, input.lng));

    const posRes = await this.db.run(
      `INSERT INTO positions (device_id, lat, lng, altitude, speed_kmh, course, battery, ignition, address, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        device.id,
        input.lat,
        input.lng,
        input.altitude ?? 2600,
        input.speedKmh,
        course,
        battery,
        ignition ? 1 : 0,
        address,
        recordedAt,
      ]
    );

    await this.db.run(
      `UPDATE devices SET
         status = 'online',
         last_lat = ?,
         last_lng = ?,
         last_speed_kmh = ?,
         last_course = ?,
         last_battery = ?,
         last_ignition = ?,
         last_address = ?,
         last_update = ?
       WHERE id = ?`,
      [
        input.lat,
        input.lng,
        input.speedKmh,
        course,
        battery,
        ignition ? 1 : 0,
        address,
        recordedAt,
        device.id,
      ]
    );

    const alarmsTriggered = await this.alarmEngine.evaluatePosition({
      device,
      lat: input.lat,
      lng: input.lng,
      speedKmh: input.speedKmh,
      battery,
      ignition,
      prevIgnition,
      prevLat,
      prevLng,
      prevSpeedKmh,
    });

    const updatedDevice = (await this.db.get<DeviceRow>(
      `SELECT d.*, u.name AS owner_name, u.email AS owner_email, c.name AS company_name
       FROM devices d
       JOIN users u ON u.id = d.owner_id
       LEFT JOIN companies c ON c.id = d.company_id
       WHERE d.id = ?`,
      [device.id]
    ))!;
    const posRow = (await this.db.get<PositionRow>(`SELECT * FROM positions WHERE id = ?`, [
      posRes.lastInsertId,
    ]))!;

    const deviceDTO = toDeviceDTO(updatedDevice);
    const positionDTO = toPositionDTO(posRow);

    this.wsHub.broadcastToDeviceSubscribers(device.owner_id, 'position_update', {
      device: deviceDTO,
      position: positionDTO,
    });

    return { device: deviceDTO, position: positionDTO, alarmsTriggered };
  }
}

/**
 * Simulador automático opcional de movimiento GPS en tiempo real.
 * Mueve suavemente las motos no bloqueadas para probar el mapa y notificaciones sin GPS físico.
 */
export class GpsSimulator {
  private timer: NodeJS.Timeout | null = null;
  private step = 0;

  constructor(private db: AppDatabase, private positionService: PositionService) {}

  isRunning(): boolean {
    return this.timer !== null;
  }

  start(intervalMs = 5000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(): Promise<void> {
    this.step += 1;
    const devices = await this.db.all<DeviceRow>(`SELECT * FROM devices WHERE engine_locked = 0`);
    for (const dev of devices) {
      if (dev.last_lat === null || dev.last_lng === null) continue;
      const angle = (this.step * 0.4 + dev.id * 1.3) % (Math.PI * 2);
      const dLat = Math.cos(angle) * 0.0012;
      const dLng = Math.sin(angle) * 0.0012;
      const newSpeed = Math.round(28 + Math.abs(Math.sin(angle)) * 34);
      const newBatt = Math.max(15, Number((dev.last_battery - 0.1).toFixed(1)));
      await this.positionService.ingest({
        deviceId: dev.id,
        lat: Number((dev.last_lat + dLat).toFixed(6)),
        lng: Number((dev.last_lng + dLng).toFixed(6)),
        speedKmh: newSpeed,
        battery: newBatt,
        ignition: true,
      });
    }
  }
}
